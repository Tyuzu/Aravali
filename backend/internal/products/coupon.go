package products

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"scav/config"
	"scav/infra"
	"scav/utils"
)

type itemCouponPayload struct {
	Code      string  `json:"code"`
	Discount  float64 `json:"discount"`
	ExpiresAt string  `json:"expiresAt"`
	Active    *bool   `json:"active"`
}

type itemCoupon struct {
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

func AddItemCoupon(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID := utils.GetUserIDFromRequest(r)
		if userID == "" {
			utils.RespondWithError(w, http.StatusUnauthorized, "Unauthorized")
			return
		}

		itemType := strings.ToLower(strings.TrimSpace(utils.GetParam(r, "type")))
		if itemType == "" {
			switch {
			case strings.Contains(r.URL.Path, "/farms/product/"):
				itemType = "product"
			case strings.Contains(r.URL.Path, "/farms/tool/"):
				itemType = "tool"
			}
		}
		itemID := strings.TrimSpace(utils.GetParam(r, "id"))
		if itemType != "product" && itemType != "tool" {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid item type")
			return
		}
		if itemID == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Item ID is required")
			return
		}

		var item map[string]any
		if err := app.DB.FindOne(r.Context(), config.Collections.ProductCollection, map[string]any{"productid": itemID, "type": itemType}, &item); err != nil {
			utils.RespondWithError(w, http.StatusNotFound, "Item not found")
			return
		}
		ownerID, _ := item["userid"].(string)
		if ownerID != userID {
			utils.RespondWithError(w, http.StatusForbidden, "Only the item creator can add coupons")
			return
		}

		var payload itemCouponPayload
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

		var existing itemCoupon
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

		coupon := itemCoupon{
			ID:         "coupon_" + utils.GenerateRandomString(16),
			Code:       code,
			Discount:   payload.Discount,
			ExpiresAt:  expiresAt,
			Active:     active,
			EntityID:   itemID,
			EntityType: "product",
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
