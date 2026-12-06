package merch

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"scav/config"
	"scav/infra"
	"scav/utils"
)

type merchCouponPayload struct {
	Code      string  `json:"code"`
	Discount  float64 `json:"discount"`
	ExpiresAt string  `json:"expiresAt"`
	Active    *bool   `json:"active"`
}

type merchCoupon struct {
	ID         string    `bson:"_id,omitempty" json:"id,omitempty"`
	Code       string    `bson:"code" json:"code"`
	Discount   float64   `bson:"discount" json:"discount"`
	ExpiresAt  time.Time `bson:"expiresat" json:"expiresat"`
	Active     bool      `bson:"active" json:"active"`
	EntityID   string    `bson:"entityid" json:"entityid"`
	EntityType string    `bson:"entitytype" json:"entitytype"`
	CreatedAt  time.Time `bson:"createdAt" json:"createdAt"`
	UpdatedAt  time.Time `bson:"updatedAt" json:"updatedAt"`
}

func AddMerchCoupon(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID, ok := r.Context().Value(config.UserIDKey).(string)
		if !ok || userID == "" {
			utils.RespondWithError(w, http.StatusUnauthorized, "Unauthorized")
			return
		}

		entityType := utils.GetParam(r, "entityType")
		entityID := utils.GetParam(r, "eventid")
		merchID := utils.GetParam(r, "merchid")
		if !validateEntityType(entityType) || entityID == "" || merchID == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid merchandise identity")
			return
		}

		ownerID, err := getEntityOwner(r.Context(), app, entityType, entityID)
		if err != nil {
			utils.RespondWithError(w, http.StatusForbidden, "Cannot verify merchandise ownership")
			return
		}
		if ownerID != userID {
			utils.RespondWithError(w, http.StatusForbidden, "Only the merchandise creator can add coupons")
			return
		}

		var merch Merch
		if err := app.DB.FindOne(r.Context(), config.Collections.MerchCollection, map[string]any{"merchid": merchID, "entity_type": entityType, "entity_id": entityID}, &merch); err != nil {
			utils.RespondWithError(w, http.StatusNotFound, "Merchandise not found")
			return
		}

		var payload merchCouponPayload
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid coupon payload")
			return
		}

		code := strings.ToLower(strings.TrimSpace(payload.Code))
		if code == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Coupon code is required")
			return
		}
		if payload.Discount <= 0 || payload.Discount > 100 {
			utils.RespondWithError(w, http.StatusBadRequest, "Discount must be between 1 and 100")
			return
		}

		var existing merchCoupon
		if err := app.DB.FindOne(r.Context(), config.Collections.CouponCollection, map[string]any{"code": code}, &existing); err == nil {
			utils.RespondWithError(w, http.StatusConflict, "Coupon code already exists")
			return
		}

		var expiresAt time.Time
		if strings.TrimSpace(payload.ExpiresAt) != "" {
			parsed, err := time.Parse(time.RFC3339, strings.TrimSpace(payload.ExpiresAt))
			if err != nil {
				utils.RespondWithError(w, http.StatusBadRequest, "Invalid expiry date")
				return
			}
			expiresAt = parsed
		}

		active := true
		if payload.Active != nil {
			active = *payload.Active
		}

		coupon := merchCoupon{
			ID:         "coupon_" + utils.GenerateRandomString(16),
			Code:       code,
			Discount:   payload.Discount,
			ExpiresAt:  expiresAt,
			Active:     active,
			EntityID:   merch.MerchID,
			EntityType: "merch",
			CreatedAt:  time.Now().UTC(),
			UpdatedAt:  time.Now().UTC(),
		}
		if err := app.DB.Insert(r.Context(), config.Collections.CouponCollection, coupon); err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to create coupon")
			return
		}
		utils.RespondWithJSON(w, http.StatusCreated, coupon)
	}
}
