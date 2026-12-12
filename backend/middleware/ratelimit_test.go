package middleware

import (
	"net/http/httptest"
	"testing"
	"time"

	"golang.org/x/time/rate"
)

func TestRateLimiterAllowsBurst(t *testing.T) {
	rl := NewRateLimiter(1, 10, time.Minute, 100)
	defer rl.Stop()

	req := httptest.NewRequest("GET", "/", nil)
	req.RemoteAddr = "192.0.2.10:1234"

	for i := 0; i < 10; i++ {
		if !rl.Allow(req) {
			t.Fatalf("request %d was rejected despite available burst capacity", i+1)
		}
	}
	if rl.Allow(req) {
		t.Fatal("limiter allowed more than burst capacity")
	}
}

func TestRateLimiterEvictsLeastRecentlyUsedEntry(t *testing.T) {
	rl := NewRateLimiter(rate.Limit(1), 1, time.Minute, 2)
	defer rl.Stop()

	first := rl.getLimiter("192.0.2.1")
	time.Sleep(time.Millisecond)
	second := rl.getLimiter("192.0.2.2")
	time.Sleep(time.Millisecond)
	third := rl.getLimiter("192.0.2.1")
	time.Sleep(time.Millisecond)
	fourth := rl.getLimiter("192.0.2.3")

	if first == nil || second == nil || third == nil || fourth == nil {
		t.Fatal("getLimiter returned nil")
	}
	if third != first {
		t.Fatal("recently used limiter was evicted")
	}

	if len(rl.visitors) != 2 {
		t.Fatalf("visitor count = %d, want 2", len(rl.visitors))
	}
	if _, exists := rl.visitors["192.0.2.2"]; exists {
		t.Fatal("least recently used entry was not evicted")
	}
}

func TestExtractClientIP(t *testing.T) {
	req := httptest.NewRequest("GET", "/", nil)
	req.Header.Set("X-Forwarded-For", "203.0.113.7, 10.0.0.1")
	if got := extractClientIP(req); got != "203.0.113.7" {
		t.Fatalf("extractClientIP() = %q, want 203.0.113.7", got)
	}
}
