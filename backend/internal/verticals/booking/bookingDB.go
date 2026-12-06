package booking

import (
	"context"

	"scav/config"
	"scav/infra/db"
)

var (
	slotsCollection    = config.Collections.SlotCollection
	bookingsCollection = config.Collections.BookingsCollection
	dateCapsCollection = config.Collections.DateCapsCollection
	tiersCollection    = config.Collections.TiersCollection
)

// DB helper wrappers for booking package. Keeps all Mongo interactions here.

func FindSlots(ctx context.Context, d db.Database, filter any, result any) error {
	return d.FindMany(ctx, slotsCollection, filter, result)
}

func FindBookings(ctx context.Context, d db.Database, filter any, result any) error {
	return d.FindMany(ctx, bookingsCollection, filter, result)
}

func FindTiers(ctx context.Context, d db.Database, filter any, result any) error {
	return d.FindMany(ctx, tiersCollection, filter, result)
}

func CountBookings(ctx context.Context, d db.Database, filter any) (int64, error) {
	return d.CountDocuments(ctx, bookingsCollection, filter)
}

func FindSlotByID(ctx context.Context, d db.Database, id string, out *Slot) error {
	return d.FindOne(ctx, slotsCollection, map[string]any{"id": id}, out)
}

func FindTierByID(ctx context.Context, d db.Database, id string, out *Tier) error {
	return d.FindOne(ctx, tiersCollection, map[string]any{"id": id}, out)
}

func FindDateCap(ctx context.Context, d db.Database, entityType, entityId, date string, out *DateCap) error {
	return d.FindOne(ctx, dateCapsCollection, map[string]any{"entityType": entityType, "entityId": entityId, "date": date}, out)
}

func FindDateBookings(ctx context.Context, d db.Database, entityType, entityId, date string, out any) error {
	return d.FindMany(ctx, bookingsCollection, map[string]any{
		"entityType": entityType,
		"entityId":   entityId,
		"date":       date,
		"status":     map[string]any{"$ne": StatusCancelled},
	}, out)
}

func FindVendorAvailability(ctx context.Context, d db.Database, vendorId string, date string, out any) error {
	return d.FindMany(ctx, config.Collections.VendorAvailabilityCollection, map[string]any{"vendorid": vendorId, "start_date": map[string]any{"$lte": date}, "end_date": map[string]any{"$gte": date}}, out)
}

func InsertBooking(ctx context.Context, d db.Database, b Booking) error {
	return d.InsertOne(ctx, bookingsCollection, b)
}

func UpdateBookingStatusByID(ctx context.Context, d db.Database, bookingID string, update any, out *Booking) error {
	return d.FindOneAndUpdate(ctx, bookingsCollection, map[string]any{"id": bookingID}, update, out)
}

func UpdateDateCapacity(ctx context.Context, d db.Database, entityType, entityId, date string, payload any) (any, error) {
	return d.UpdateOne(ctx, dateCapsCollection, map[string]any{"entityType": entityType, "entityId": entityId, "date": date}, payload)
}

func DeleteSlotByID(ctx context.Context, d db.Database, slotID string) (int64, error) {
	return d.DeleteOne(ctx, slotsCollection, map[string]any{"id": slotID})
}

func DeleteBookingsBySlot(ctx context.Context, d db.Database, slotID string) error {
	return d.DeleteMany(ctx, bookingsCollection, map[string]any{"slotId": slotID})
}

func InsertSlotsMany(ctx context.Context, d db.Database, docs []any) error {
	return d.InsertMany(ctx, slotsCollection, docs)
}

func InsertTier(ctx context.Context, d db.Database, t Tier) error {
	return d.InsertOne(ctx, tiersCollection, t)
}

func DeleteTierByID(ctx context.Context, d db.Database, tierID string) (int64, error) {
	return d.DeleteOne(ctx, tiersCollection, map[string]any{"id": tierID})
}

func InsertSlot(ctx context.Context, d db.Database, s Slot) error {
	return d.InsertOne(ctx, slotsCollection, s)
}

func DeleteSlotsByTier(ctx context.Context, d db.Database, tierID string) error {
	return d.DeleteMany(ctx, slotsCollection, map[string]any{"tierId": tierID})
}

func DeleteBookingsByTier(ctx context.Context, d db.Database, tierID string) error {
	return d.DeleteMany(ctx, bookingsCollection, map[string]any{"tierId": tierID})
}
