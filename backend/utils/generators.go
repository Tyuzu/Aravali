package utils

import (
	"crypto/rand"
	"net/http"
	"sync/atomic"
	"time"
)

var (
	fallbackCounter uint64
	letterRunes     = []rune("abcdefghijklmnopqrstuvwxyz0123456789_ABCDEFGHIJKLMNOPQRSTUVWXYZ")
	digitRunes      = []rune("0123456789")
)

// --- CSRF Token Generation ---

func CSRF(w http.ResponseWriter, r *http.Request) {
	csrf := GenerateRandomString(12)
	RespondWithJSON(w, http.StatusOK, map[string]any{
		"ok":         true,
		"csrf_token": csrf,
	})
}

// --- Random String and ID Generators ---

// GenerateRandomString creates a random alphanumeric string of length n.
func GenerateRandomString(n int) string {
	b := make([]byte, n)
	_, err := rand.Read(b)
	if err != nil {
		b = fallbackBytes(n)
	}
	result := make([]rune, n)
	for i := range b {
		result[i] = letterRunes[int(b[i])%len(letterRunes)]
	}
	return string(result)
}

// GenerateRandomDigitString creates a random numeric string of length n.
func GenerateRandomDigitString(n int) string {
	b := make([]byte, n)
	_, err := rand.Read(b)
	if err != nil {
		b = fallbackBytes(n)
	}
	result := make([]rune, n)
	for i := range b {
		result[i] = digitRunes[int(b[i])%len(digitRunes)]
	}
	return string(result)
}

func fallbackBytes(n int) []byte {
	out := make([]byte, n)
	seed := time.Now().UnixNano()
	for i := range out {
		seed = (seed*6364136223846793005 + 1442695040888963407)
		out[i] = byte(seed >> 24)
		atomic.AddUint64(&fallbackCounter, 1)
	}
	return out
}
