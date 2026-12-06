package crops

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"scav/config"
	"scav/infra"
	"scav/internal/farms"
	"scav/utils"
)

type cropCouponPayload struct {
	Code      string  `json:"code"`
	Discount  float64 `json:"discount"`
	ExpiresAt string  `json:"expiresAt"`
	Active    *bool   `json:"active"`
}

type cropCoupon struct {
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

func AddCropCoupon(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		farmID := utils.GetParam(r, "id")
		cropID := utils.GetParam(r, "cropid")
		userID := utils.GetUserIDFromRequest(r)

		if farmID == "" || cropID == "" || userID == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid farm, crop, or user")
			return
		}

		var farm farms.Farm
		if err := app.DB.FindOne(ctx, config.Collections.FarmsCollection, map[string]any{"farmid": farmID}, &farm); err != nil {
			utils.RespondWithError(w, http.StatusNotFound, "Farm not found")
			return
		}
		if farm.CreatedBy != userID {
			utils.RespondWithError(w, http.StatusForbidden, "Only the farm creator can add crop coupons")
			return
		}

		var crop farms.Crop
		if err := app.DB.FindOne(ctx, config.Collections.CropsCollection, map[string]any{"cropid": cropID, "farmid": farmID}, &crop); err != nil {
			utils.RespondWithError(w, http.StatusNotFound, "Crop not found on this farm")
			return
		}

		var payload cropCouponPayload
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

		var existing cropCoupon
		if err := app.DB.FindOne(ctx, config.Collections.CouponCollection, map[string]any{"code": code}, &existing); err == nil {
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

		coupon := cropCoupon{
			ID:         "coupon_" + utils.GenerateRandomString(16),
			Code:       code,
			Discount:   payload.Discount,
			ExpiresAt:  expiresAt,
			Active:     active,
			EntityID:   crop.CropId,
			EntityType: "crop",
			CreatedAt:  time.Now().UTC(),
			UpdatedAt:  time.Now().UTC(),
		}

		if err := app.DB.Insert(ctx, config.Collections.CouponCollection, coupon); err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to create coupon")
			return
		}

		utils.RespondWithJSON(w, http.StatusCreated, coupon)
	}
}
