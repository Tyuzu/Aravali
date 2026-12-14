package filemgr

import (
	"strings"
	"testing"
)

func TestEnsureSafeIdentifier(t *testing.T) {
	got := ensureSafeIdentifier("../User ID / 123")
	if got != "user_id_123" {
		t.Fatalf("ensureSafeIdentifier() = %q", got)
	}

	got = ensureSafeIdentifier(strings.Repeat("a", 200))
	if len(got) != 128 {
		t.Fatalf("identifier length = %d, want 128", len(got))
	}
}

func TestValidateStoredFilename(t *testing.T) {
	valid := []string{"uuid-123.jpg", "photo_1.png", "A1.mp3"}
	for _, name := range valid {
		if err := validateStoredFilename(name); err != nil {
			t.Errorf("validateStoredFilename(%q): %v", name, err)
		}
	}

	invalid := []string{"", ".", "..", "../secret.jpg", `..\\secret.jpg`, "bad name.jpg", "photo"}
	for _, name := range invalid {
		if err := validateStoredFilename(name); err == nil {
			t.Errorf("validateStoredFilename(%q) unexpectedly succeeded", name)
		}
	}
}

func TestDetectSignatureMIME(t *testing.T) {
	tests := []struct {
		name string
		data []byte
		want string
	}{
		{"png", []byte("\x89PNG\r\n\x1a\nrest"), "image/png"},
		{"jpeg", []byte{0xff, 0xd8, 0xff, 0xe0}, "image/jpeg"},
		{"pdf", []byte("%PDF-1.7 rest"), "application/pdf"},
		{"mp3", []byte("ID3rest"), "audio/mpeg"},
		{"unknown", []byte("hello"), ""},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := detectSignatureMIME(tt.data); got != tt.want {
				t.Fatalf("detectSignatureMIME() = %q, want %q", got, tt.want)
			}
		})
	}
}
