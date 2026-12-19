package pay

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/stripe/stripe-go/v83"
	"github.com/stripe/stripe-go/v83/paymentintent"

	"scav/utils"
)

func (p *PaymentService) TopUp(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := utils.GetUserIDFromRequest(r)

	var req struct {
		Amount int64  `json:"amount"`
		Method string `json:"method"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Amount <= 0 || req.Method == "" {
		utils.RespondWithError(w, http.StatusBadRequest, "invalid request")
		return
	}

	allowedMethods := map[string]bool{"card": true, "upi": true, "bank": true}
	if !allowedMethods[req.Method] {
		utils.RespondWithError(w, http.StatusBadRequest, "unsupported topup method")
		return
	}

	const maxTopUpAmount = 10000000 // ₹100,000 in paise
	if req.Amount > maxTopUpAmount {
		utils.RespondWithError(w, http.StatusBadRequest, "topup amount exceeds maximum allowed")
		return
	}

	const minTopUpAmount = 5000 // ₹50.00 in paise
	if req.Amount < minTopUpAmount {
		utils.RespondWithError(w, http.StatusBadRequest, "Minimum top-up amount is ₹50.00")
		return
	}

	// ────────── REDIS LOCK ──────────

	lockKey := "wallet_topup_lock:" + userID
	lockToken := utils.GetUUID()

	locked, err := p.app.Cache.SetNX(
		ctx,
		lockKey,
		[]byte(lockToken),
		30*time.Second,
	)
	if err != nil {
		utils.RespondWithError(w, http.StatusInternalServerError, "lock error")
		return
	}

	if !locked {
		utils.RespondWithError(w, http.StatusTooManyRequests, "retry")
		return
	}

	defer func() {
		_ = p.app.Cache.Del(ctx, lockKey)
	}()

	// ────────── ACCOUNT ──────────

	accID, err := p.getOrCreateAccount(ctx, userID)
	if err != nil {
		utils.RespondWithError(w, http.StatusInternalServerError, "account error")
		return
	}

	idempotencyKey := r.Header.Get("Idempotency-Key")
	if existing, err := p.findTransactionByIdempotencyKey(ctx, idempotencyKey, userID); err == nil {
		utils.RespondWithJSON(w, http.StatusOK, map[string]interface{}{
			"success":        true,
			"initiated":      existing.Status == "initiated",
			"transaction_id": existing.ID,
			"status":         existing.Status,
		})
		return
	}

	txnID := utils.GetUUID()
	now := time.Now()

	txn := Transaction{
		ID:             txnID,
		UserID:         userID,
		Type:           "topup",
		Method:         req.Method,
		Amount:         req.Amount,
		Currency:       "INR",
		FromAccount:    "external",
		ToAccount:      accID,
		Status:         "initiated",
		IdempotencyKey: idempotencyKey,
		CreatedAt:      now,
		UpdatedAt:      now,
	}

	if err := p.createTransactionRecord(ctx, txn); err != nil {
		http.Error(w, "failed", http.StatusInternalServerError)
		return
	}

	pi, err := paymentintent.New(&stripe.PaymentIntentParams{
		Amount:   stripe.Int64(req.Amount),
		Currency: stripe.String("inr"),
		Metadata: map[string]string{
			"topupTxnID":  txnID,
			"topupUserID": userID,
			"kind":        "wallet_topup",
		},
	})
	if err != nil {
		p.failTxn(ctx, txnID)
		if strings.Contains(strings.ToLower(err.Error()), "amount_too_small") {
			utils.RespondWithError(w, http.StatusBadRequest, "Minimum top-up amount is ₹50.00")
			return
		}
		utils.RespondWithError(w, http.StatusBadGateway, "Payment provider could not create the top-up. Please try again.")
		return
	}
	if _, err := p.app.DB.UpdateOne(ctx, transactionsCollection, map[string]any{
		"_id": txnID, "userid": userID, "status": "initiated",
	}, map[string]any{"$set": map[string]any{
		"meta.payment_intent_id": pi.ID,
		"updated_at":             time.Now(),
	}}); err != nil {
		_, _ = paymentintent.Cancel(pi.ID, nil)
		p.failTxn(ctx, txnID)
		utils.RespondWithError(w, http.StatusInternalServerError, "failed to save payment details")
		return
	}

	utils.RespondWithJSON(w, http.StatusOK, map[string]interface{}{
		"success":        true,
		"initiated":      true,
		"transaction_id": txnID,
		"clientSecret":   pi.ClientSecret,
	})
}

func (p *PaymentService) CancelTopUp(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := utils.GetUserIDFromRequest(r)
	var req struct {
		TransactionID string `json:"transaction_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.TransactionID == "" {
		utils.RespondWithError(w, http.StatusBadRequest, "transaction_id is required")
		return
	}

	txn, err := p.findTransactionByID(ctx, req.TransactionID)
	if err != nil || txn.UserID != userID || txn.Type != "topup" {
		utils.RespondWithError(w, http.StatusNotFound, "top-up not found")
		return
	}
	if txn.Status != "initiated" {
		utils.RespondWithJSON(w, http.StatusOK, map[string]any{
			"success": txn.Status == "canceled",
			"status":  txn.Status,
		})
		return
	}

	piID, _ := txn.Meta["payment_intent_id"].(string)
	if piID == "" {
		utils.RespondWithError(w, http.StatusConflict, "payment intent is unavailable; top-up remains pending")
		return
	}

	pi, err := paymentintent.Get(piID, nil)
	if err != nil {
		utils.RespondWithError(w, http.StatusBadGateway, "could not verify payment status")
		return
	}
	if pi.Metadata["kind"] != "wallet_topup" || pi.Metadata["topupTxnID"] != txn.ID || pi.Metadata["topupUserID"] != userID {
		utils.RespondWithError(w, http.StatusConflict, "payment intent does not match this top-up")
		return
	}
	if pi.Status == stripe.PaymentIntentStatusSucceeded {
		utils.RespondWithJSON(w, http.StatusConflict, map[string]any{
			"success": false,
			"status":  "initiated",
			"message": "payment already completed; wallet update is processing",
		})
		return
	}
	if pi.Status != stripe.PaymentIntentStatusCanceled {
		if _, err := paymentintent.Cancel(pi.ID, nil); err != nil {
			utils.RespondWithJSON(w, http.StatusConflict, map[string]any{
				"success": false,
				"status":  "initiated",
				"message": "payment is still processing and could not be canceled",
			})
			return
		}
	}

	_, err = p.app.DB.UpdateOne(ctx, transactionsCollection, map[string]any{
		"_id": txn.ID, "userid": userID, "type": "topup", "status": "initiated",
	}, map[string]any{"$set": map[string]any{
		"status":     "canceled",
		"updated_at": time.Now(),
	}})
	if err != nil {
		utils.RespondWithError(w, http.StatusInternalServerError, "payment canceled but transaction update failed")
		return
	}

	utils.RespondWithJSON(w, http.StatusOK, map[string]any{
		"success": true,
		"status":  "canceled",
	})
}
