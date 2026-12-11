package translation

import (
	"bytes"
	"encoding/json"
	"net/http"
	"os"
	"strings"
	"time"

	"scav/utils"
)

type translateRequest struct {
	Text string `json:"text"`
}

type libreTranslateRequest struct {
	Text   string `json:"q"`
	Source string `json:"source"`
	Target string `json:"target"`
	Format string `json:"format"`
	APIKey string `json:"api_key,omitempty"`
}

type libreTranslateResponse struct {
	TranslatedText string `json:"translatedText"`
	Error          string `json:"error"`
}

func Translate() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var input translateRequest
		if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
			utils.RespondWithJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid request body"})
			return
		}

		text := strings.TrimSpace(input.Text)
		if text == "" {
			utils.RespondWithJSON(w, http.StatusBadRequest, map[string]string{"error": "Text is required"})
			return
		}
		if len([]rune(text)) > 5000 {
			utils.RespondWithJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "Text exceeds 5000 characters"})
			return
		}

		source := strings.TrimSpace(r.URL.Query().Get("from"))
		target := strings.TrimSpace(r.URL.Query().Get("to"))
		if source == "" || source == "unknown" {
			source = "auto"
		}
		if target == "" {
			target = "en"
		}
		if len(source) > 10 || len(target) > 10 {
			utils.RespondWithJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid language code"})
			return
		}

		providerURL := strings.TrimSpace(os.Getenv("TRANSLATE_URL"))
		if providerURL == "" {
			providerURL = "https://libretranslate.com/translate"
		}

		payload := libreTranslateRequest{
			Text:   text,
			Source: source,
			Target: target,
			Format: "text",
			APIKey: strings.TrimSpace(os.Getenv("TRANSLATE_API_KEY")),
		}
		body, err := json.Marshal(payload)
		if err != nil {
			utils.RespondWithJSON(w, http.StatusInternalServerError, map[string]string{"error": "Unable to prepare translation"})
			return
		}

		req, err := http.NewRequestWithContext(r.Context(), http.MethodPost, providerURL, bytes.NewReader(body))
		if err != nil {
			utils.RespondWithJSON(w, http.StatusBadGateway, map[string]string{"error": "Unable to prepare translation request"})
			return
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json")
		req.Header.Set("User-Agent", "Aravali/1.0")

		client := &http.Client{Timeout: 12 * time.Second}
		resp, err := client.Do(req)
		if err != nil {
			utils.RespondWithJSON(w, http.StatusBadGateway, map[string]string{"error": "Translation service unavailable"})
			return
		}
		defer resp.Body.Close()

		var result libreTranslateResponse
		if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
			utils.RespondWithJSON(w, http.StatusBadGateway, map[string]string{"error": "Invalid translation service response"})
			return
		}
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			message := strings.TrimSpace(result.Error)
			if message == "" {
				message = "Translation service returned an error"
			}
			utils.RespondWithJSON(w, http.StatusBadGateway, map[string]string{"error": message})
			return
		}
		if strings.TrimSpace(result.TranslatedText) == "" {
			utils.RespondWithJSON(w, http.StatusBadGateway, map[string]string{"error": "Translation service returned no text"})
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, map[string]string{"translated": result.TranslatedText})
	}
}
