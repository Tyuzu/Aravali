package farms

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"time"

	"scav/infra"
	"scav/utils"
)

type openMeteoResponse struct {
	Current struct {
		Temperature         float64 `json:"temperature_2m"`
		Humidity            int     `json:"relative_humidity_2m"`
		ApparentTemperature float64 `json:"apparent_temperature"`
		Precipitation       float64 `json:"precipitation"`
		WeatherCode         int     `json:"weather_code"`
		WindSpeed           float64 `json:"wind_speed_10m"`
	} `json:"current"`
}

type reverseGeocodeResponse struct {
	Address struct {
		City    string `json:"city"`
		Town    string `json:"town"`
		Village string `json:"village"`
		County  string `json:"county"`
		State   string `json:"state"`
		Country string `json:"country"`
	} `json:"address"`
}

func weatherIcon(code int) string {
	switch {
	case code == 0:
		return "☀️"
	case code == 1 || code == 2:
		return "🌤️"
	case code == 3:
		return "☁️"
	case code == 45 || code == 48:
		return "🌫️"
	case code >= 51 && code <= 67:
		return "🌧️"
	case code >= 71 && code <= 77:
		return "🌨️"
	case code >= 80 && code <= 82:
		return "🌦️"
	case code >= 95:
		return "⛈️"
	default:
		return "🌤️"
	}
}

func GetWeather(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		lat, latErr := strconv.ParseFloat(r.URL.Query().Get("lat"), 64)
		lng, lngErr := strconv.ParseFloat(r.URL.Query().Get("lng"), 64)
		if latErr != nil || lngErr != nil || lat < -90 || lat > 90 || lng < -180 || lng > 180 {
			utils.RespondWithJSON(w, http.StatusBadRequest, map[string]string{"error": "Valid lat and lng parameters are required"})
			return
		}

		client := &http.Client{Timeout: 8 * time.Second}
		query := url.Values{}
		query.Set("latitude", strconv.FormatFloat(lat, 'f', 6, 64))
		query.Set("longitude", strconv.FormatFloat(lng, 'f', 6, 64))
		query.Set("current", "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m")
		query.Set("timezone", "auto")

		req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, "https://api.open-meteo.com/v1/forecast?"+query.Encode(), nil)
		if err != nil {
			utils.RespondWithJSON(w, http.StatusBadGateway, map[string]string{"error": "Unable to prepare weather request"})
			return
		}

		resp, err := client.Do(req)
		if err != nil {
			utils.RespondWithJSON(w, http.StatusBadGateway, map[string]string{"error": "Unable to reach weather service"})
			return
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			utils.RespondWithJSON(w, http.StatusBadGateway, map[string]string{"error": "Weather service returned an error"})
			return
		}

		var weather openMeteoResponse
		if err := json.NewDecoder(resp.Body).Decode(&weather); err != nil {
			utils.RespondWithJSON(w, http.StatusBadGateway, map[string]string{"error": "Invalid weather response"})
			return
		}

		location := fmt.Sprintf("%.4f, %.4f", lat, lng)
		reverseURL := fmt.Sprintf("https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=%s&lon=%s", url.QueryEscape(strconv.FormatFloat(lat, 'f', 6, 64)), url.QueryEscape(strconv.FormatFloat(lng, 'f', 6, 64)))
		reverseReq, reverseErr := http.NewRequestWithContext(r.Context(), http.MethodGet, reverseURL, nil)
		if reverseErr == nil {
			reverseReq.Header.Set("User-Agent", "Aravali/1.0")
			reverseResp, reverseReqErr := client.Do(reverseReq)
			if reverseReqErr == nil {
				defer reverseResp.Body.Close()
				if reverseResp.StatusCode == http.StatusOK {
					var place reverseGeocodeResponse
					if json.NewDecoder(reverseResp.Body).Decode(&place) == nil {
						for _, name := range []string{place.Address.City, place.Address.Town, place.Address.Village, place.Address.County, place.Address.State} {
							if name != "" {
								location = name
								if place.Address.Country != "" {
									location += " — " + place.Address.Country
								}
								break
							}
						}
					}
				}
			}
		}

		response := WeatherResponse{
			Location:  location,
			Icon:      weatherIcon(weather.Current.WeatherCode),
			AirTemp:   weather.Current.Temperature,
			Humidity:  weather.Current.Humidity,
			WindSpeed: weather.Current.WindSpeed,
			SoilTemp:  weather.Current.ApparentTemperature,
			Rain24h:   weather.Current.Precipitation,
		}

		utils.RespondWithJSON(w, http.StatusOK, response)
	}
}
