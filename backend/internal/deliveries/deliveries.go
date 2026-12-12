package deliveries

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math/big"
	"net/http"
	"time"

	"scav/infra"
	"scav/utils"
)

// Handler for generic status updates (e.g. PATCH /api/v1/deliveries/:deliveryid/status)
func UpdateDeliveryStatus(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		deliveryID := utils.GetParam(r, "deliveryid")

		var req struct {
			Status string `json:"status"`
			OTP    string `json:"otp"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid request body")
			return
		}

		switch req.Status {
		case "AVAILABLE":
			req.Status = StatusCreated
		case "CLAIMED":
			req.Status = StatusAssigned
		}

		ctx := r.Context()
		tenantID := GetTenantIDFromContext(ctx)
		userID := utils.GetUserIDFromRequest(r)
		current, err := fetchDeliveryForRead(ctx, app, deliveryID, tenantID)
		if err != nil {
			utils.RespondWithError(w, http.StatusNotFound, "Delivery not found")
			return
		}

		if req.Status == StatusCancelled {
			if current.UserID != userID {
				utils.RespondWithError(w, http.StatusForbidden, "Only the sender can cancel this delivery")
				return
			}
		} else if req.Status == StatusAssigned || req.Status == StatusAccepted || req.Status == StatusPickedUp || req.Status == StatusInTransit || req.Status == StatusDelivered {
			if current.DriverID == nil || *current.DriverID == "" || (*current.DriverID != userID && *current.DriverID != GetDriverIDFromContext(ctx)) {
				utils.RespondWithError(w, http.StatusForbidden, "Only the assigned courier can update this delivery")
				return
			}
		}

		if req.Status == StatusDelivered {
			if req.OTP == "" {
				utils.RespondWithError(w, http.StatusBadRequest, "Handover OTP is required")
				return
			}
			if current.HandoverOTPHash == "" || hashHandoverOTP(req.OTP) != current.HandoverOTPHash {
				utils.RespondWithError(w, http.StatusUnauthorized, "Invalid handover OTP")
				return
			}
		}

		delivery, err := updateDeliveryStatus(app, r, deliveryID, req.Status)
		if err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, err.Error())
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, delivery)
	}
}

func CancelDelivery(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		deliveryID := utils.GetParam(r, "deliveryid")
		ctx := r.Context()
		current, err := fetchDeliveryForRead(ctx, app, deliveryID, GetTenantIDFromContext(ctx))
		if err != nil {
			utils.RespondWithError(w, http.StatusNotFound, "Delivery not found")
			return
		}
		if current.UserID != utils.GetUserIDFromRequest(r) {
			utils.RespondWithError(w, http.StatusForbidden, "Only the sender can cancel this delivery")
			return
		}
		delivery, err := updateDeliveryStatus(app, r, deliveryID, StatusCancelled)
		if err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, err.Error())
			return
		}
		utils.RespondWithJSON(w, http.StatusOK, delivery)
	}
}

func AssignDriver(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		deliveryID := utils.GetParam(r, "deliveryid")
		tenantID := GetTenantIDFromContext(r.Context())

		var req struct {
			DriverID string `json:"driver_id"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid request body")
			return
		}

		ctx := r.Context()
		current, err := fetchDeliveryForRead(ctx, app, deliveryID, tenantID)
		if err != nil || current.UserID != utils.GetUserIDFromRequest(r) {
			utils.RespondWithError(w, http.StatusForbidden, "Only the sender can assign a courier")
			return
		}
		updated, err := upsertDeliveryAssignment(ctx, app, deliveryID, tenantID, req.DriverID, utils.GetUserIDFromRequest(r))
		if err != nil {
			if err.Error() == "delivery not found" {
				utils.RespondWithError(w, http.StatusNotFound, "Delivery not found")
				return
			}
			utils.RespondWithError(w, http.StatusConflict, err.Error())
			return
		}
		utils.RespondWithJSON(w, http.StatusOK, updated)
	}
}

func AcceptAssignment(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		deliveryID := utils.GetParam(r, "deliveryid")
		if _, err := authorizeCourierLifecycle(app, r, deliveryID, false); err != nil {
			utils.RespondWithError(w, http.StatusForbidden, err.Error())
			return
		}
		delivery, err := updateDeliveryStatus(app, r, deliveryID, StatusAccepted)
		if err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, err.Error())
			return
		}
		utils.RespondWithJSON(w, http.StatusOK, delivery)
	}
}

func MarkPickedUp(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		deliveryID := utils.GetParam(r, "deliveryid")
		if _, err := authorizeCourierLifecycle(app, r, deliveryID, false); err != nil {
			utils.RespondWithError(w, http.StatusForbidden, err.Error())
			return
		}
		delivery, err := updateDeliveryStatus(app, r, deliveryID, StatusPickedUp)
		if err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, err.Error())
			return
		}
		utils.RespondWithJSON(w, http.StatusOK, delivery)
	}
}

func StartDelivery(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		deliveryID := utils.GetParam(r, "deliveryid")
		if _, err := authorizeCourierLifecycle(app, r, deliveryID, false); err != nil {
			utils.RespondWithError(w, http.StatusForbidden, err.Error())
			return
		}
		delivery, err := updateDeliveryStatus(app, r, deliveryID, StatusInTransit)
		if err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, err.Error())
			return
		}
		utils.RespondWithJSON(w, http.StatusOK, delivery)
	}
}

func CompleteDelivery(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		deliveryID := utils.GetParam(r, "deliveryid")
		if _, err := authorizeCourierLifecycle(app, r, deliveryID, true); err != nil {
			utils.RespondWithError(w, http.StatusUnauthorized, err.Error())
			return
		}
		delivery, err := updateDeliveryStatus(app, r, deliveryID, StatusDelivered)
		if err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, err.Error())
			return
		}
		utils.RespondWithJSON(w, http.StatusOK, delivery)
	}
}

func updateDeliveryStatus(app *infra.Deps, r *http.Request, deliveryID string, newStatus string) (*Delivery, error) {
	ctx := r.Context()
	userID := utils.GetUserIDFromRequest(r)
	tenantID := GetTenantIDFromContext(ctx)
	return updateDeliveryStatusRecord(ctx, app, deliveryID, tenantID, userID, newStatus)
}

func CreateDelivery(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			PickupLoc      Location   `json:"pickup_loc"`
			DropoffLoc     Location   `json:"dropoff_loc"`
			PickupContact  string     `json:"pickup_contact"`
			DropoffContact string     `json:"dropoff_contact"`
			Payout         float64    `json:"payout"`
			PackageWeight  float64    `json:"package_weight"`
			VehicleType    string     `json:"vehicle_type"`
			IsFragile      bool       `json:"is_fragile"`
			ExpiresAt      *time.Time `json:"expires_at"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid request body")
			return
		}
		if len(req.PickupLoc.Address) < 5 || len(req.DropoffLoc.Address) < 5 {
			utils.RespondWithError(w, http.StatusBadRequest, "Pickup and dropoff addresses are required")
			return
		}
		if req.PickupLoc.Lat < -90 || req.PickupLoc.Lat > 90 || req.PickupLoc.Lng < -180 || req.PickupLoc.Lng > 180 ||
			req.DropoffLoc.Lat < -90 || req.DropoffLoc.Lat > 90 || req.DropoffLoc.Lng < -180 || req.DropoffLoc.Lng > 180 {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid pickup or dropoff coordinates")
			return
		}

		ctx := r.Context()
		now := time.Now()
		deliveryID := utils.GenerateRandomString(18)
		otp, otpHash, err := generateHandoverOTP()
		if err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to generate handover security code")
			return
		}

		delivery := Delivery{
			DeliveryID:          deliveryID,
			UserID:              utils.GetUserIDFromRequest(r),
			TenantID:            GetTenantIDFromContext(ctx),
			Status:              StatusCreated,
			PickupLoc:           req.PickupLoc,
			DropoffLoc:          req.DropoffLoc,
			PickupContact:       req.PickupContact,
			DropoffContact:      req.DropoffContact,
			Payout:              req.Payout,
			PackageWeight:       req.PackageWeight,
			VehicleType:         req.VehicleType,
			IsFragile:           req.IsFragile,
			ExpiresAt:           req.ExpiresAt,
			HandoverOTPHash:     otpHash,
			HandoverOTP:         otp,
			PublicTrackingToken: utils.GenerateRandomString(32),
			CreatedAt:           now,
			UpdatedAt:           now,
			StatusHistory: []StatusHistoryItem{{
				Status: StatusCreated, Timestamp: now, UpdatedBy: utils.GetUserIDFromRequest(r),
			}},
		}

		if req.ExpiresAt == nil {
			expires := now.Add(45 * time.Minute)
			delivery.ExpiresAt = &expires
		}

		if err := saveDelivery(ctx, app, delivery); err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to create delivery")
			return
		}

		_ = app.NatsConn.Publish("deliveries.created", []byte(delivery.DeliveryID))
		utils.RespondWithJSON(w, http.StatusCreated, delivery)
	}
}

func GetMyDeliveries(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		userID := utils.GetUserIDFromRequest(r)
		tenantID := GetTenantIDFromContext(ctx)

		myDeliveries, err := findMyDeliveries(ctx, app, userID, tenantID)
		if err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to fetch deliveries")
			return
		}
		utils.RespondWithJSON(w, http.StatusOK, myDeliveries)
	}
}

func GetDeliveryByID(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		deliveryID := utils.GetParam(r, "deliveryid")
		tenantID := GetTenantIDFromContext(r.Context())
		if deliveryID == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Missing delivery ID")
			return
		}

		ctx := r.Context()
		cacheKey := fmt.Sprintf("delivery:%s:%s", tenantID, deliveryID)

		if cached, err := app.Cache.Get(ctx, cacheKey); err == nil && len(cached) > 0 {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(cached)
			return
		}

		delivery, err := fetchDeliveryForRead(ctx, app, deliveryID, tenantID)
		if err != nil {
			utils.RespondWithError(w, http.StatusNotFound, "Delivery not found")
			return
		}

		if bytes, err := json.Marshal(delivery); err == nil {
			_ = app.Cache.Set(ctx, cacheKey, bytes, 15*time.Minute)
		}

		utils.RespondWithJSON(w, http.StatusOK, delivery)
	}
}

func generateHandoverOTP() (string, string, error) {
	max := big.NewInt(1000000)
	n, err := rand.Int(rand.Reader, max)
	if err != nil {
		return "", "", err
	}
	otp := fmt.Sprintf("%06d", n.Int64())
	return otp, hashHandoverOTP(otp), nil
}

func hashHandoverOTP(otp string) string {
	sum := sha256.Sum256([]byte(otp))
	return hex.EncodeToString(sum[:])
}

func authorizeCourierLifecycle(app *infra.Deps, r *http.Request, deliveryID string, requireOTP bool) (*Delivery, error) {
	ctx := r.Context()
	tenantID := GetTenantIDFromContext(ctx)
	delivery, err := fetchDeliveryForRead(ctx, app, deliveryID, tenantID)
	if err != nil {
		return nil, fmt.Errorf("delivery not found")
	}
	userID := utils.GetUserIDFromRequest(r)
	driverID := GetDriverIDFromContext(ctx)
	if delivery.DriverID == nil || *delivery.DriverID == "" || (*delivery.DriverID != userID && *delivery.DriverID != driverID) {
		return nil, fmt.Errorf("only the assigned courier can update this delivery")
	}
	if requireOTP {
		var req struct {
			OTP string `json:"otp"`
		}
		if r.Body != nil {
			_ = json.NewDecoder(r.Body).Decode(&req)
		}
		if req.OTP == "" || delivery.HandoverOTPHash == "" || hashHandoverOTP(req.OTP) != delivery.HandoverOTPHash {
			return nil, fmt.Errorf("invalid handover OTP")
		}
	}
	return &delivery, nil
}
