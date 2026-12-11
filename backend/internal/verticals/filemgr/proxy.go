package filemgr

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"image"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	workers "scav/infra/workers"

	"github.com/disintegration/imaging"
)

const (
	CacheDir          = "./static/mediacache/media"
	CacheMaxAge       = 72 * time.Hour
	ClientTimeout     = 12 * time.Second
	MaxPixelsAllowed  = 4096 * 4096
	StreamThresholdPx = 8 * 1024 * 1024
	MaxImageBytes     = 200 * 1024 * 1024
	ProbeLimit        = 64 * 1024
	MaxFetchers       = 8
	MaxEncoders       = 6
)

var (
	httpClient = &http.Client{
		Timeout: ClientTimeout,
		Transport: &http.Transport{
			DialContext: safeProxyDialContext,
		},
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) > 10 {
				return errors.New("too many redirects")
			}
			if !isAllowedHost(req.URL.Hostname()) {
				return errors.New("redirect blocked: disallowed host")
			}
			return nil
		},
	}
	DomainBlocklist = map[string]bool{}
	DomainAllowlist = map[string]bool{}
	fetchSem        = make(chan struct{}, MaxFetchers)
)

// ProxyHandler fetches external images, resizes/caches them safely, and serves content.
func ProxyHandler(w http.ResponseWriter, r *http.Request) {
	// Extract raw target URL from either route path (/static/proxy/https://...) or query parameter (?url=https://...)
	rawTarget := strings.TrimPrefix(r.URL.Path, "/static/proxy")
	rawTarget = strings.TrimPrefix(rawTarget, "/")

	if rawTarget == "" {
		rawTarget = r.URL.Query().Get("url")
	}

	target, err := normalizeTarget(rawTarget)
	if err != nil {
		http.Error(w, "invalid url", http.StatusBadRequest)
		return
	}

	u, err := url.Parse(target)
	if err != nil {
		http.Error(w, "invalid url", http.StatusBadRequest)
		return
	}

	if !isAllowedHost(u.Hostname()) {
		http.Error(w, "blocked host", http.StatusForbidden)
		return
	}

	_ = os.MkdirAll(CacheDir, 0o750)

	wParam, _ := strconv.Atoi(r.URL.Query().Get("w"))
	hParam, _ := strconv.Atoi(r.URL.Query().Get("h"))
	qParam, _ := strconv.Atoi(r.URL.Query().Get("q"))
	if wParam < 0 || wParam > 4096 {
		wParam = 0
	}
	if hParam < 0 || hParam > 4096 {
		hParam = 0
	}
	if qParam <= 0 || qParam > 100 {
		qParam = 80
	}

	format := strings.ToLower(r.URL.Query().Get("format"))
	if format == "jpeg" || format == "jpg" {
		format = "jpeg"
	} else {
		format = "jpeg"
	}

	cacheKey := target + "|w=" + strconv.Itoa(wParam) + "|h=" + strconv.Itoa(hParam) + "|q=" + strconv.Itoa(qParam) + "|format=" + format
	cachePath := filepath.Join(CacheDir, hashURL(cacheKey))

	// Return cached version if fresh
	if fi, err := os.Stat(cachePath); err == nil && time.Since(fi.ModTime()) < CacheMaxAge {
		serveCacheFile(w, r, cachePath)
		return
	}

	resp, err := fetchWithContext(r.Context(), target)
	if err != nil {
		http.Error(w, "fetch failed", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		http.Error(w, "upstream error", http.StatusBadGateway)
		return
	}

	contentType := strings.ToLower(resp.Header.Get("Content-Type"))
	if !strings.HasPrefix(contentType, "image/") {
		if err := streamToCache(resp.Body, cachePath); err != nil {
			http.Error(w, "stream fail", http.StatusBadGateway)
			return
		}
		serveCacheFile(w, r, cachePath)
		return
	}

	// Read initial header bytes to probe image dimensions safely
	head, err := io.ReadAll(io.LimitReader(resp.Body, ProbeLimit))
	if err != nil && err != io.EOF {
		http.Error(w, "probe fail", http.StatusBadGateway)
		return
	}

	cfg, _, err := image.DecodeConfig(bytes.NewReader(head))
	if err != nil {
		streamFallback(w, r, cachePath, contentType, head, resp.Body)
		return
	}

	totalPx := int64(cfg.Width) * int64(cfg.Height)
	if totalPx > StreamThresholdPx || totalPx > MaxPixelsAllowed {
		streamFallback(w, r, cachePath, contentType, head, resp.Body)
		return
	}

	fullReader := io.MultiReader(bytes.NewReader(head), resp.Body)
	full, err := io.ReadAll(io.LimitReader(fullReader, MaxImageBytes))
	if err != nil {
		streamFallback(w, r, cachePath, contentType, head, resp.Body)
		return
	}

	img, _, err := image.Decode(bytes.NewReader(full))
	if err != nil {
		streamFallback(w, r, cachePath, contentType, head, resp.Body)
		return
	}

	if wParam > 0 || hParam > 0 {
		switch {
		case wParam > 0 && hParam > 0:
			img = imaging.Fit(img, wParam, hParam, imaging.Lanczos)
		case wParam > 0:
			img = imaging.Resize(img, wParam, 0, imaging.Lanczos)
		case hParam > 0:
			img = imaging.Resize(img, 0, hParam, imaging.Lanczos)
		}
	}

	if err := workers.EncodeJPEG(img, cachePath, qParam); err != nil {
		http.Error(w, "encode fail", http.StatusBadGateway)
		return
	}

	serveCacheFile(w, r, cachePath)
}

// serveCacheFile directly streams the file on disk to the client using http.ServeContent,
// avoiding path-resolution issues present in http.ServeFile when routing through handlers.
func serveCacheFile(w http.ResponseWriter, r *http.Request, cachePath string) {
	file, err := os.Open(cachePath)
	if err != nil {
		http.Error(w, "file read error", http.StatusInternalServerError)
		return
	}
	defer file.Close()

	fi, err := file.Stat()
	if err != nil {
		http.Error(w, "file stat error", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Cache-Control", "public, max-age=86400")
	http.ServeContent(w, r, filepath.Base(cachePath), fi.ModTime(), file)
}

func hashURL(input string) string {
	h := sha256.Sum256([]byte(input))
	return hex.EncodeToString(h[:])
}

func normalizeTarget(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", errors.New("empty url")
	}

	if u, err := url.PathUnescape(raw); err == nil {
		raw = u
	}

	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}

	u, err := url.Parse(raw)
	if err != nil {
		return "", err
	}

	if u.User != nil {
		return "", errors.New("userinfo not allowed")
	}

	if u.Scheme != "http" && u.Scheme != "https" {
		return "", errors.New("unsupported scheme")
	}

	if u.Host == "" {
		return "", errors.New("missing host")
	}

	return u.String(), nil
}

func isAllowedHost(host string) bool {
	host = strings.ToLower(strings.TrimSpace(host))
	host = strings.TrimSuffix(host, ".")
	host = strings.Trim(host, "[]")
	if zone := strings.IndexByte(host, '%'); zone >= 0 {
		host = host[:zone]
	}

	if DomainBlocklist[host] {
		return false
	}
	if len(DomainAllowlist) > 0 && !DomainAllowlist[host] {
		return false
	}

	// Resolve IP addresses and prevent targeting internal or loopback addresses
	ips, err := net.LookupIP(host)
	if err != nil || len(ips) == 0 {
		return false
	}

	for _, ip := range ips {
		if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsUnspecified() {
			return false
		}
	}
	return true
}

func fetchWithContext(ctx context.Context, target string) (*http.Response, error) {
	select {
	case fetchSem <- struct{}{}:
		defer func() { <-fetchSem }()
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if err != nil {
		return nil, err
	}

	return httpClient.Do(req)
}

func streamFallback(w http.ResponseWriter, r *http.Request, cachePath, contentType string, head []byte, body io.Reader) {
	_ = contentType
	if err := streamToCache(io.MultiReader(bytes.NewReader(head), body), cachePath); err != nil {
		http.Error(w, "stream fail", http.StatusBadGateway)
		return
	}
	serveCacheFile(w, r, cachePath)
}

func streamToCache(src io.Reader, cachePath string) error {
	limited := io.LimitReader(src, MaxImageBytes+1)
	var written int64
	if err := workers.SaveAtomically(cachePath, func(f *os.File) error {
		n, err := io.Copy(f, limited)
		written = n
		if err != nil {
			return err
		}
		if written > MaxImageBytes {
			return errors.New("upstream response too large")
		}
		return nil
	}); err != nil {
		return err
	}
	return nil
}

// encoding and atomic save delegated to infra/workers

func safeProxyDialContext(ctx context.Context, network, address string) (net.Conn, error) {
	host, port, err := net.SplitHostPort(address)
	if err != nil {
		return nil, err
	}
	if !isAllowedHost(host) {
		return nil, errors.New("redirect blocked: disallowed host")
	}

	ips, err := net.LookupIP(host)
	if err != nil || len(ips) == 0 {
		return nil, errors.New("host lookup failed")
	}

	var dialErr error
	for _, ip := range ips {
		if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsUnspecified() {
			continue
		}

		conn, err := (&net.Dialer{Timeout: ClientTimeout}).DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
		if err == nil {
			return conn, nil
		}
		dialErr = err
	}
	if dialErr != nil {
		return nil, dialErr
	}
	return nil, errors.New("no public address available")
}
