package middleware

import (
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/time/rate"
)

// visitorEntry tracks a rate limiter and its last access time for TTL-based cleanup
type visitorEntry struct {
	limiter  *rate.Limiter
	lastSeen time.Time
}

// RateLimiter is a middleware struct with configuration and visitor state
type RateLimiter struct {
	visitors     map[string]*visitorEntry
	mu           sync.Mutex
	rate         rate.Limit
	burst        int
	cleanupAfter time.Duration
	maxEntries   int
	stopChan     chan struct{}
	stopOnce     sync.Once
}

// NewRateLimiter initializes a new RateLimiter with a background cleanup goroutine
func NewRateLimiter(r rate.Limit, b int, cleanupAfter time.Duration, maxEntries int) *RateLimiter {
	if cleanupAfter <= 0 {
		cleanupAfter = 10 * time.Minute
	}
	if maxEntries <= 0 {
		maxEntries = 10000
	}

	rl := &RateLimiter{
		visitors:     make(map[string]*visitorEntry),
		rate:         r,
		burst:        b,
		cleanupAfter: cleanupAfter,
		maxEntries:   maxEntries,
		stopChan:     make(chan struct{}),
	}
	// Start single cleanup goroutine
	go rl.cleanupLoop()
	return rl
}

// cleanupLoop periodically removes stale entries from the visitors map
func (rl *RateLimiter) cleanupLoop() {
	interval := rl.cleanupAfter / 2
	if interval <= 0 {
		interval = time.Minute
	}
	ticker := time.NewTicker(interval) // cleanup twice per TTL
	defer ticker.Stop()

	for {
		select {
		case <-rl.stopChan:
			return
		case <-ticker.C:
			rl.mu.Lock()
			now := time.Now()
			for ip, entry := range rl.visitors {
				if now.Sub(entry.lastSeen) > rl.cleanupAfter {
					delete(rl.visitors, ip)
				}
			}
			rl.mu.Unlock()
		}
	}
}

// Stop gracefully shuts down the cleanup goroutine
func (rl *RateLimiter) Stop() {
	rl.stopOnce.Do(func() {
		close(rl.stopChan)
	})
}

// getLimiter returns an existing limiter or creates a new one, updating lastSeen time
func (rl *RateLimiter) getLimiter(ip string) *rate.Limiter {
	rl.mu.Lock()
	defer rl.mu.Unlock()

	if entry, exists := rl.visitors[ip]; exists {
		entry.lastSeen = time.Now()
		return entry.limiter
	}

	// Evict the least-recently-used entry instead of applying a much stricter
	// fallback limiter to all traffic once the cache reaches its size limit.
	if len(rl.visitors) >= rl.maxEntries {
		var oldestIP string
		var oldestSeen time.Time
		for candidateIP, entry := range rl.visitors {
			if oldestIP == "" || entry.lastSeen.Before(oldestSeen) {
				oldestIP = candidateIP
				oldestSeen = entry.lastSeen
			}
		}
		if oldestIP != "" {
			delete(rl.visitors, oldestIP)
		}
	}

	limiter := rate.NewLimiter(rl.rate, rl.burst)
	rl.visitors[ip] = &visitorEntry{
		limiter:  limiter,
		lastSeen: time.Now(),
	}

	return limiter
}

// extractClientIP tries to determine the client's real IP address.
func extractClientIP(r *http.Request) string {
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		for _, part := range strings.Split(xff, ",") {
			ip := strings.TrimSpace(part)
			if ip != "" {
				if host, _, err := net.SplitHostPort(ip); err == nil {
					return host
				}
				return strings.Trim(ip, "[]")
			}
		}
	}

	if xri := strings.TrimSpace(r.Header.Get("X-Real-IP")); xri != "" {
		if host, _, err := net.SplitHostPort(xri); err == nil {
			return host
		}
		return strings.Trim(xri, "[]")
	}

	ip, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return ip
}

// retryAfterSeconds returns a bounded delay that tells the client when to retry.
func retryAfterSeconds(limiter *rate.Limiter) string {
	reservation := limiter.Reserve()
	if !reservation.OK() {
		return "60"
	}
	delay := reservation.Delay()
	reservation.Cancel()

	seconds := int(delay / time.Second)
	if delay%time.Second != 0 {
		seconds++
	}
	if seconds < 1 {
		seconds = 1
	}
	if seconds > 60 {
		seconds = 60
	}
	return strconv.Itoa(seconds)
}

// Limit is the standard middleware for wrapping http.HandlerFunc
func (rl *RateLimiter) Limit(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ip := extractClientIP(r)
		limiter := rl.getLimiter(ip)

		if !limiter.Allow() {
			w.Header().Set("Retry-After", retryAfterSeconds(limiter))
			http.Error(w, "Too many requests. Please try again later.", http.StatusTooManyRequests)
			return
		}

		next(w, r)
	}
}

// LimitHandler adapts the Limit middleware for use with standard http.Handler interface
func (rl *RateLimiter) LimitHandler(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ip := extractClientIP(r)
		limiter := rl.getLimiter(ip)

		if !limiter.Allow() {
			w.Header().Set("Retry-After", retryAfterSeconds(limiter))
			http.Error(w, "Too many requests. Please try again later.", http.StatusTooManyRequests)
			return
		}

		next.ServeHTTP(w, r)
	})
}

// Allow checks if a request is allowed based on rate limiting
func (rl *RateLimiter) Allow(r *http.Request) bool {
	ip := extractClientIP(r)
	limiter := rl.getLimiter(ip)
	return limiter.Allow()
}
