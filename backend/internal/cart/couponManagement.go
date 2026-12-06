package cart

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"scav/config"
	"scav/infra"
	"scav/utils"
)

var couponCollectionForAdmin = config.Collections.CouponCollection

type couponPayload struct {
	Code       string  `json:"code"`
	Discount   float64 `json:"discount"`
	ExpiresAt  string  `json:"expiresAt"`
	Active     *bool   `json:"active"`
	EntityID   string  `json:"entityId"`
	EntityType string  `json:"entityType"`
}

func normalizeCouponScope(entityType string) string {
	value := strings.ToLower(strings.TrimSpace(entityType))
	switch value {
	case "product", "products", "tool", "tools", "vendor":
		return "product"
	case "merch", "merchandise", "event", "place":
		return "merch"
	case "crop", "crops", "farm":
		return "crop"
	case "general", "cart", "":
		return "general"
	default:
		return value
	}
}

func CreateCoupon(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var payload couponPayload
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid request payload")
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

		scope := normalizeCouponScope(payload.EntityType)
		if scope == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Coupon scope is required")
			return
		}

		var existing Coupon
		if err := app.DB.FindOne(r.Context(), couponCollectionForAdmin, map[string]any{"code": code}, &existing); err == nil {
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

		coupon := Coupon{
			ID:         "coupon_" + utils.GenerateRandomString(16),
			Code:       code,
			Discount:   payload.Discount,
			ExpiresAt:  expiresAt,
			Active:     active,
			EntityID:   strings.TrimSpace(payload.EntityID),
			EntityType: scope,
			CreatedAt:  time.Now().UTC(),
			UpdatedAt:  time.Now().UTC(),
		}

		if coupon.EntityID == "" {
			coupon.EntityID = "general"
		}

		if err := app.DB.Insert(r.Context(), couponCollectionForAdmin, coupon); err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to create coupon")
			return
		}

		utils.RespondWithJSON(w, http.StatusCreated, coupon)
	}
}

func ListCoupons(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		coupons := []Coupon{}
		if err := app.DB.FindMany(r.Context(), couponCollectionForAdmin, map[string]any{}, &coupons); err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to load coupons")
			return
		}
		utils.RespondWithJSON(w, http.StatusOK, coupons)
	}
}

func UpdateCoupon(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		couponID := utils.GetParam(r, "id")
		if couponID == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Coupon ID is required")
			return
		}

		var payload couponPayload
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid request payload")
			return
		}

		updates := map[string]any{
			"updatedAt": time.Now().UTC(),
		}
		if strings.TrimSpace(payload.Code) != "" {
			updates["code"] = strings.ToLower(strings.TrimSpace(payload.Code))
		}
		if payload.Discount > 0 {
			if payload.Discount > 100 {
				utils.RespondWithError(w, http.StatusBadRequest, "Discount must be between 1 and 100")
				return
			}
			updates["discount"] = payload.Discount
		}
		if payload.Active != nil {
			updates["active"] = *payload.Active
		}
		if strings.TrimSpace(payload.EntityType) != "" {
			updates["entitytype"] = normalizeCouponScope(payload.EntityType)
		}
		if strings.TrimSpace(payload.EntityID) != "" {
			updates["entityid"] = strings.TrimSpace(payload.EntityID)
		}
		if strings.TrimSpace(payload.ExpiresAt) != "" {
			expiresAt, err := time.Parse(time.RFC3339, strings.TrimSpace(payload.ExpiresAt))
			if err != nil {
				utils.RespondWithError(w, http.StatusBadRequest, "Invalid expiry date")
				return
			}
			updates["expiresat"] = expiresAt
		}

		if _, err := app.DB.UpdateOne(r.Context(), couponCollectionForAdmin, map[string]any{"$or": []any{map[string]any{"id": couponID}, map[string]any{"_id": couponID}}}, map[string]any{"$set": updates}); err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to update coupon")
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, map[string]any{"message": "Coupon updated"})
	}
}

func DeleteCoupon(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		couponID := utils.GetParam(r, "id")
		if couponID == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Coupon ID is required")
			return
		}
		deleted, err := app.DB.DeleteOne(r.Context(), couponCollectionForAdmin, map[string]any{"$or": []any{map[string]any{"id": couponID}, map[string]any{"_id": couponID}}})
		if err != nil || deleted == 0 {
			utils.RespondWithError(w, http.StatusNotFound, "Coupon not found")
			return
		}
		utils.RespondWithJSON(w, http.StatusOK, map[string]any{"message": "Coupon deleted"})
	}
}
