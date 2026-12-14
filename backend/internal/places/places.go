package places

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"scav/config"
	"scav/config/mqevent"
	"scav/infra"
	"scav/infra/mq"
	"scav/internal/beats/userdata"
	placedb "scav/internal/places/placedb"
	"scav/utils"
	"strconv"
	"strings"
	"time"
)

func parseAndBuildPlace(r *http.Request, mode string) (Place, map[string]any, error) {
	err := r.ParseMultipartForm(10 << 20)
	if err != nil {
		return Place{}, nil, fmt.Errorf("unable to parse form")
	}

	place := Place{}
	update := map[string]any{}

	apply := func(key string, val interface{}) {
		update[key] = val
		switch key {
		case "name":
			place.Name = val.(string)
		case "address":
			place.Address = val.(string)
		case "description":
			place.Description = val.(string)
		case "category":
			place.Category = val.(string)
		case "capacity":
			place.Capacity = val.(int)
		case "city":
			place.City = val.(string)
		case "country":
			place.Country = val.(string)
		case "zipCode":
			place.ZipCode = val.(string)
		case "phone":
			place.Phone = val.(string)
		case "location":
			place.Location = val.(Coordinates)
		case "banner":
			place.Banner = val.(string)
		case "placeid":
			place.PlaceID = val.(string)
		case "created_at":
			place.CreatedAt = val.(time.Time)
		case "updated_at":
			place.UpdatedAt = val.(time.Time)
		case "status":
			place.Status = val.(string)
		}
	}

	// required fields
	name := strings.TrimSpace(r.FormValue("name"))
	if mode == "create" && name == "" {
		return Place{}, nil, fmt.Errorf("name is required")
	}
	if name != "" {
		apply("name", name)
	}

	address := strings.TrimSpace(r.FormValue("address"))
	if mode == "create" && address == "" {
		return Place{}, nil, fmt.Errorf("address is required")
	}
	if address != "" {
		apply("address", address)
	}

	description := strings.TrimSpace(r.FormValue("description"))
	if mode == "create" && description == "" {
		return Place{}, nil, fmt.Errorf("description is required")
	}
	if description != "" {
		apply("description", description)
	}

	category := strings.TrimSpace(r.FormValue("category"))
	if mode == "create" && category == "" {
		return Place{}, nil, fmt.Errorf("category is required")
	}
	if category != "" {
		apply("category", category)
	}

	capacityStr := strings.TrimSpace(r.FormValue("capacity"))
	if mode == "create" && capacityStr == "" {
		return Place{}, nil, fmt.Errorf("capacity is required")
	}
	if capacityStr != "" {
		capacity, err := strconv.Atoi(capacityStr)
		if err != nil || capacity <= 0 {
			return Place{}, nil, fmt.Errorf("capacity must be a positive integer")
		}
		apply("capacity", capacity)
	}

	// optional
	if city := strings.TrimSpace(r.FormValue("city")); city != "" {
		apply("city", city)
	}
	if country := strings.TrimSpace(r.FormValue("country")); country != "" {
		apply("country", country)
	}
	if zipcode := strings.TrimSpace(r.FormValue("zipCode")); zipcode != "" {
		apply("zipCode", zipcode)
	}
	if phone := strings.TrimSpace(r.FormValue("phone")); phone != "" {
		if len(phone) < 7 || len(phone) > 15 {
			return Place{}, nil, fmt.Errorf("phone number must contain 7 to 15 digits")
		}
		for _, digit := range phone {
			if digit < '0' || digit > '9' {
				return Place{}, nil, fmt.Errorf("phone number must contain digits only")
			}
		}
		apply("phone", phone)
	}

	latitudeStr := strings.TrimSpace(r.FormValue("latitude"))
	longitudeStr := strings.TrimSpace(r.FormValue("longitude"))
	if latitudeStr != "" || longitudeStr != "" {
		if latitudeStr == "" || longitudeStr == "" {
			return Place{}, nil, fmt.Errorf("latitude and longitude are both required")
		}
		latitude, latErr := strconv.ParseFloat(latitudeStr, 64)
		longitude, lonErr := strconv.ParseFloat(longitudeStr, 64)
		if latErr != nil || lonErr != nil || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180 {
			return Place{}, nil, fmt.Errorf("invalid coordinates")
		}
		apply("location", Coordinates{Latitude: latitude, Longitude: longitude})
	} else if mode == "create" {
		return Place{}, nil, fmt.Errorf("place location is required")
	}

	// timestamps + ids
	if mode == "create" {
		id := utils.GenerateRandomString(14)
		now := time.Now()

		apply("placeid", id)
		apply("created_at", now)
		apply("status", "active")
	} else {
		apply("updated_at", time.Now())
	}

	return place, update, nil
}

// --- CreatePlace endpoint ---
func CreatePlace(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		place, _, err := parseAndBuildPlace(r, "create")
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}

		requestingUserID, ok := r.Context().Value(config.UserIDKey).(string)
		if !ok {
			http.Error(w, "Invalid user", http.StatusBadRequest)
			return
		}
		place.CreatedBy = requestingUserID

		// Insert using db.Database interface
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		if err := placedb.InsertPlace(ctx, app, place); err != nil {
			http.Error(w, "Error creating place", http.StatusInternalServerError)
			return
		}

		// Set user data
		userdata.SetUserData("place", place.PlaceID, requestingUserID, "", "", app)

		mqpayload, _ := json.Marshal(mqevent.PlaceCreatedPayload{})

		_ = mq.PublishWithMeta(ctx, app.MQ, mqevent.PlaceCreatedEvent, mqpayload)

		utils.RespondWithJSON(w, http.StatusCreated, place)
	}
}
