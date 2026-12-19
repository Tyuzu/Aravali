package stripe

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	log "scav/utils/logger"
	"time"

	"scav/config"
	"scav/infra"
	"scav/utils"
	"scav/utils/logger"

	"github.com/joho/godotenv"
	"github.com/stripe/stripe-go/v83"
	"github.com/stripe/stripe-go/v83/paymentintent"
	"github.com/stripe/stripe-go/v83/webhook"
)

func init() {
	_ = godotenv.Load()
	key := os.Getenv("STRIPE_SECRET_KEY")
	if key == "" {
		// Do not panic in init; tests and local dev may not set this.
		log.Println("STRIPE_SECRET_KEY not set; stripe functionality will be disabled until configured")
		return
	}
	stripe.Key = key
}

/* ----------------------------------------
   Create Payment Intent
---------------------------------------- */

type CreatePaymentIntentRequest struct {
	PaymentType string `json:"paymentType"`
	Amount      int64  `json:"amount"`
	Currency    string `json:"currency"`
	EntityType  string `json:"entityType"`
	EntityId    any    `json:"entityId"`
	Description string `json:"description"`
}

func resolveStripeAmount(ctx context.Context, app *infra.Deps, paymentType, entityType, entityID string, requested int64) (int64, error) {
	if paymentType == "funding" {
		if requested <= 0 || requested > 100000000 {
			return 0, fmt.Errorf("invalid funding amount")
		}
		return requested, nil
	}
	if paymentType != "purchase" || entityID == "" {
		return 0, fmt.Errorf("invalid payment context")
	}

	var amount int64
	switch entityType {
	case "order":
		var regular struct {
			Total int64 `bson:"total" json:"total"`
		}
		if err := app.DB.FindOne(ctx, config.Collections.OrderCollection, map[string]any{"orderId": entityID}, &regular); err == nil && regular.Total > 0 {
			amount = regular.Total
		} else {
			var farm struct {
				PriceAtPurchase float64 `bson:"priceAtPurchase" json:"priceAtPurchase"`
			}
			if err := app.DB.FindOne(ctx, config.Collections.FarmOrdersCollection, map[string]any{"orderid": entityID}, &farm); err != nil {
				return 0, fmt.Errorf("order not found")
			}
			amount = int64(farm.PriceAtPurchase * 100)
		}
	case "ticket":
		var entity struct {
			Price int64 `bson:"price" json:"price"`
		}
		if err := app.DB.FindOne(ctx, config.Collections.TicketsCollection, map[string]any{"ticketid": entityID}, &entity); err != nil {
			return 0, fmt.Errorf("ticket not found")
		}
		amount = entity.Price
	case "product":
		var entity struct {
			Price int64 `bson:"price" json:"price"`
		}
		if err := app.DB.FindOne(ctx, config.Collections.ProductCollection, map[string]any{"productid": entityID}, &entity); err != nil {
			return 0, fmt.Errorf("product not found")
		}
		amount = entity.Price
	case "menu":
		var entity struct {
			Price int64 `bson:"price" json:"price"`
		}
		if err := app.DB.FindOne(ctx, config.Collections.MenuCollection, map[string]any{"menuid": entityID}, &entity); err != nil {
			return 0, fmt.Errorf("menu item not found")
		}
		amount = entity.Price
	case "booking":
		var entity struct {
			Price int64 `bson:"price" json:"price"`
		}
		if err := app.DB.FindOne(ctx, config.Collections.BookingsCollection, map[string]any{"bookingid": entityID}, &entity); err != nil {
			return 0, fmt.Errorf("booking not found")
		}
		amount = entity.Price
	case "merch":
		var entity struct {
			Price int64 `bson:"price" json:"price"`
		}
		if err := app.DB.FindOne(ctx, config.Collections.MerchCollection, map[string]any{"merchid": entityID}, &entity); err != nil {
			return 0, fmt.Errorf("merch item not found")
		}
		amount = entity.Price
	case "crop":
		var entity struct {
			Price int64 `bson:"price" json:"price"`
		}
		if err := app.DB.FindOne(ctx, config.Collections.CropsCollection, map[string]any{"cropid": entityID}, &entity); err != nil {
			return 0, fmt.Errorf("crop not found")
		}
		amount = entity.Price
	case "service":
		var entity struct {
			Price int64 `bson:"price" json:"price"`
		}
		if err := app.DB.FindOne(ctx, config.Collections.ServiceCollection, map[string]any{"serviceid": entityID}, &entity); err != nil {
			return 0, fmt.Errorf("service not found")
		}
		amount = entity.Price
	default:
		return 0, fmt.Errorf("unsupported purchase entity")
	}
	if amount <= 0 {
		return 0, fmt.Errorf("invalid entity amount")
	}
	return amount, nil
}

func CreatePaymentIntent(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req CreatePaymentIntentRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid JSON")
			return
		}
		if req.EntityType == "" || req.EntityId == nil {
			utils.RespondWithError(w, http.StatusBadRequest, "Missing entity info")
			return
		}
		entityID := fmt.Sprint(req.EntityId)
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		amount, err := resolveStripeAmount(ctx, app, req.PaymentType, req.EntityType, entityID, req.Amount)
		if err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, err.Error())
			return
		}
		currency := "inr"
		if req.Currency != "" {
			currency = req.Currency
		}
		if currency != "inr" {
			utils.RespondWithError(w, http.StatusBadRequest, "Only INR payments are supported")
			return
		}

		params := &stripe.PaymentIntentParams{
			Amount:   stripe.Int64(amount),
			Currency: stripe.String(currency),
			Metadata: map[string]string{
				"paymentType": req.PaymentType,
				"entityType":  req.EntityType,
				"entityId":    entityID,
				"description": req.Description,
			},
		}

		pi, err := paymentintent.New(params)
		if err != nil {
			logger.L.Sugar().Errorw("stripe_payment_intent_error", "error", err)
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to create payment intent")
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, map[string]string{"clientSecret": pi.ClientSecret})
	}
}

/* ----------------------------------------
   Manual Payment Success Callback
---------------------------------------- */

type PaymentSuccessRequest struct {
	PaymentIntentId string `json:"paymentIntentId"`
}

func PaymentSuccess(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req PaymentSuccessRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.PaymentIntentId == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid request")
			return
		}

		pi, err := paymentintent.Get(req.PaymentIntentId, nil)
		if err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, "Unable to verify payment intent")
			return
		}
		if pi.Status != stripe.PaymentIntentStatusSucceeded {
			utils.RespondWithError(w, http.StatusConflict, "Payment has not succeeded")
			return
		}

		entityType := pi.Metadata["entityType"]
		entityID := pi.Metadata["entityId"]
		if entityType == "" || entityID == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Payment intent metadata is missing")
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		if _, err := updatePaymentStatus(ctx, entityType, entityID, pi.Amount, pi.ID, app); err != nil {
			log.Println("Payment status update failed:", err)
			utils.RespondWithError(w, http.StatusBadRequest, err.Error())
			return
		}
		w.WriteHeader(http.StatusOK)
	}
}

/* ----------------------------------------
   Stripe Webhook
---------------------------------------- */

func StripeWebhook(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		const MaxBodyBytes = int64(65536)
		r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)

		payload, err := io.ReadAll(r.Body)
		if err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid payload")
			return
		}

		sigHeader := r.Header.Get("Stripe-Signature")
		secret := os.Getenv("STRIPE_WEBHOOK_SECRET")
		if secret == "" {
			log.Println("STRIPE_WEBHOOK_SECRET missing")
			utils.RespondWithError(w, http.StatusInternalServerError, "Webhook not configured")
			return
		}

		event, err := webhook.ConstructEvent(payload, sigHeader, secret)
		if err != nil {
			log.Println("Webhook signature verification failed:", err)
			utils.RespondWithError(w, http.StatusBadRequest, "Signature verification failed")
			return
		}

		switch event.Type {

		case "payment_intent.succeeded":
			var pi stripe.PaymentIntent
			if err := json.Unmarshal(event.Data.Raw, &pi); err == nil {
				if pi.Metadata["kind"] == "wallet_topup" {
					ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
					err := processStripeTopup(ctx, pi.ID, pi.Metadata["topupTxnID"], pi.Metadata["topupUserID"], pi.Amount, app)
					cancel()
					if err != nil {
						logger.L.Sugar().Errorw("topup_processing_failed", "error", err, "payment_intent", pi.ID)
						utils.RespondWithError(w, http.StatusInternalServerError, "Failed to process wallet top-up")
						return
					}
					break
				}

				entityType := pi.Metadata["entityType"]
				entityId := pi.Metadata["entityId"]

				ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
				_, err := updatePaymentStatus(ctx, entityType, entityId, pi.Amount, pi.ID, app)
				cancel()

				if err != nil {
					logger.L.Sugar().Errorw("payment_intent_update_failed", "error", err, "payment_intent", pi.ID)
				}
			}

		case "payment_intent.payment_failed":
			var pi stripe.PaymentIntent
			if err := json.Unmarshal(event.Data.Raw, &pi); err == nil {
				if pi.Metadata["kind"] == "wallet_topup" {
					ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
					err := failStripeTopup(ctx, pi.ID, pi.Metadata["topupTxnID"], pi.Metadata["topupUserID"], app)
					cancel()
					if err != nil {
						logger.L.Sugar().Errorw("topup_failure_recording_failed", "error", err, "payment_intent", pi.ID)
						utils.RespondWithError(w, http.StatusInternalServerError, "Failed to record wallet top-up failure")
						return
					}
				}
				logger.L.Sugar().Warnw("payment_intent_failed", "payment_intent", pi.ID, "error", pi.LastPaymentError)
			}

		default:
			logger.L.Sugar().Infow("unhandled_stripe_event", "event", event.Type)
		}

		w.WriteHeader(http.StatusOK)
	}
}
