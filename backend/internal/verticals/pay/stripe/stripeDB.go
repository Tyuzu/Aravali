package stripe

import (
	"context"
	"errors"
	"time"

	"scav/config"
	"scav/infra"
)

func failStripeTopup(ctx context.Context, piID, txnID, userID string, app *infra.Deps) error {
	if txnID == "" || userID == "" {
		return errors.New("invalid topup metadata")
	}
	_, err := app.DB.UpdateOne(ctx, config.Collections.TransactionCollection, map[string]any{
		"_id": txnID, "userid": userID, "type": "topup", "status": "initiated",
	}, map[string]any{"$set": map[string]any{
		"status": "failed", "updated_at": time.Now().UTC(), "meta.payment_intent_id": piID,
	}})
	return err
}

func processStripeTopup(ctx context.Context, piID, txnID, userID string, amount int64, app *infra.Deps) error {
	if txnID == "" || userID == "" || amount <= 0 {
		return errors.New("invalid topup metadata")
	}
	var txn struct {
		ID     string `bson:"_id"`
		Status string `bson:"status"`
	}
	if err := app.DB.FindOne(ctx, config.Collections.TransactionCollection, map[string]any{"_id": txnID, "userid": userID, "type": "topup"}, &txn); err != nil {
		return err
	}
	if txn.Status == "success" {
		return nil
	}
	if txn.Status == "reversed" || txn.Status == "failed" || txn.Status == "canceled" {
		return errors.New("topup transaction is closed")
	}

	var account struct {
		ID string `bson:"_id"`
	}
	if err := app.DB.FindOne(ctx, config.Collections.AccountsCollection, map[string]any{"userid": userID}, &account); err != nil {
		return err
	}
	if err := app.DB.Inc(ctx, config.Collections.AccountsCollection, map[string]any{"_id": account.ID}, "cached_balance", amount); err != nil {
		return err
	}

	journal := map[string]any{
		"_id":            piID,
		"txn_id":         txnID,
		"debit_account":  "external",
		"credit_account": account.ID,
		"amount":         amount,
		"currency":       "INR",
		"created_at":     time.Now().UTC(),
	}
	_ = app.DB.InsertOne(ctx, config.Collections.JournalCollection, journal)
	_, err := app.DB.UpdateOne(ctx, config.Collections.TransactionCollection, map[string]any{"_id": txnID}, map[string]any{"$set": map[string]any{
		"status":                 "success",
		"updated_at":             time.Now().UTC(),
		"meta.payment_intent_id": piID,
	}})
	return err
}

var fundingCollection = config.Collections.FundingCollection
var stripeOrdersCollection = config.Collections.StripeOrdersCollection

func updatePaymentStatus(
	ctx context.Context,
	entityType string,
	entityId string,
	amount int64,
	paymentIntentId string,
	app *infra.Deps,
) (any, error) {
	var collection string
	var idField string

	switch entityType {
	case "funding", "artist", "farmer", "creator", "donation":
		collection = fundingCollection
		idField = "fundingid"
	case "order":
		collection = stripeOrdersCollection
		idField = "orderid"
	case "ticket":
		collection = config.Collections.TicketsCollection
		idField = "ticketid"
	case "product":
		collection = config.Collections.ProductCollection
		idField = "productid"
	case "menu":
		collection = config.Collections.MenuCollection
		idField = "menuid"
	case "booking":
		collection = config.Collections.BookingsCollection
		idField = "bookingid"
	case "merch":
		collection = config.Collections.MerchCollection
		idField = "merchid"
	case "crop":
		collection = config.Collections.CropsCollection
		idField = "cropid"
	case "service":
		collection = config.Collections.ServiceCollection
		idField = "serviceid"
	default:
		return nil, errors.New("invalid entityType")
	}

	update := map[string]any{
		"paid":            true,
		"amount":          amount,
		"paymentIntentId": paymentIntentId,
		"paidAt":          time.Now().UTC(),
	}

	return app.DB.Update(
		ctx,
		collection,
		map[string]any{idField: entityId},
		update,
	)
}
