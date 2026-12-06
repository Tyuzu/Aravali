package cart

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"scav/config/mqevent"
	"scav/infra"
	"scav/infra/mq"
	"scav/utils"
	log "scav/utils/logger"
)

const (
	couponTimeout = 5 * time.Second
)

/* ───────────────────────── Coupon Models ───────────────────────── */

func (r CouponRequest) validate() error {
	if strings.TrimSpace(r.Code) == "" {
		return errors.New("coupon code missing")
	}
	if strings.TrimSpace(r.EntityID) == "" || strings.TrimSpace(r.EntityType) == "" {
		return errors.New("entity details required")
	}
	return nil
}

type CouponResponse struct {
	Valid    bool    `json:"valid"`
	Discount float64 `json:"discount"`
	Message  string  `json:"message"`
}

/* ───────────────────────── Coupon Validation (SERVER) ───────────────────────── */

type CouponResult struct {
	DiscountAmount int64
}

/* ───────────────────────── Validate Coupon Handler ───────────────────────── */

// ValidateCouponHandler checks if a coupon code is applicable for an entity and returns calculated discounts.
func ValidateCouponHandler(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req CouponRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			utils.RespondWithJSON(w, http.StatusBadRequest, CouponResponse{
				Valid:   false,
				Message: "Invalid request body",
			})
			return
		}

		if err := req.validate(); err != nil {
			utils.RespondWithJSON(w, http.StatusBadRequest, CouponResponse{
				Valid:   false,
				Message: err.Error(),
			})
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), couponTimeout)
		defer cancel()

		code := strings.TrimSpace(strings.ToLower(req.Code))
		requestedType := strings.ToLower(strings.TrimSpace(req.EntityType))
		requestedEntityID := strings.TrimSpace(req.EntityID)

		entityTypes := append([]string{requestedType}, req.EntityTypes...)
		entityIDs := append([]string{requestedEntityID}, req.EntityIDs...)

		var coupon Coupon
		var err error
		for _, entityType := range entityTypes {
			if entityType == "" {
				continue
			}
			for _, entityID := range entityIDs {
				if entityID == "" {
					entityID = "general"
				}
				coupon, err = findCouponByFilter(ctx, app, map[string]any{
					"code": code, "entityid": entityID, "entitytype": entityType, "active": true,
				})
				if err == nil {
					break
				}
			}
			if err == nil {
				break
			}
		}

		if err != nil {
			coupon, err = findCouponByFilter(ctx, app, map[string]any{
				"code": code, "entityid": "general", "entitytype": "general", "active": true,
			})
		}

		if err != nil {
			utils.RespondWithJSON(w, http.StatusNotFound, CouponResponse{
				Valid: false, Message: "Coupon not valid for this entity",
			})
			return
		}

		if !coupon.ExpiresAt.IsZero() && time.Now().After(coupon.ExpiresAt) {
			utils.RespondWithJSON(w, http.StatusGone, CouponResponse{
				Valid:   false,
				Message: "Coupon expired",
			})
			return
		}

		discount := 0.0
		if req.Cart > 0 {
			discount = (req.Cart * coupon.Discount) / 100
		}

		if err := mq.PublishWithMeta(ctx, app.MQ, mqevent.CouponValidatedEvent, mqevent.CouponValidatedPayload{}); err != nil {
			log.Printf("ValidateCouponHandler: failed to publish coupon event: %v", err)
		}

		utils.RespondWithJSON(w, http.StatusOK, CouponResponse{
			Valid:    true,
			Discount: discount,
			Message:  "Coupon applied",
		})
	}
}
