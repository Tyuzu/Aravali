package ads

import (
	"encoding/json"
	"net/http"
	"sync"

	"scav/infra"
)

var (
	adsMutex sync.RWMutex
)

// TrackImpression logs ad visibility events (fires via sendBeacon).
func TrackImpression(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Content-Type", "application/json")

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusOK)
			return
		}

		adID := r.URL.Query().Get("id")
		if adID != "" && app != nil && app.Cache != nil {
			_, _ = app.Cache.Incr(r.Context(), "ad:impressions:"+adID)
		}

		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(map[string]string{"status": "recorded"})
	}
}

// TrackClick logs ad click events (fires via sendBeacon).
func TrackClick(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Content-Type", "application/json")

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusOK)
			return
		}

		adID := r.URL.Query().Get("id")
		if adID != "" && app != nil && app.Cache != nil {
			_, _ = app.Cache.Incr(r.Context(), "ad:clicks:"+adID)
		}

		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(map[string]string{"status": "recorded"})
	}
}
