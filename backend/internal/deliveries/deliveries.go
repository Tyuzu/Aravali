package deliveries

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math/big"
	"net/http"
	"strings"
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

		switch req.Status {
		case StatusCancelled:
			if !isDeliveryCanceller(&current, userID) {
				utils.RespondWithError(w, http.StatusForbidden, "Only the delivery creator or receiver can cancel this delivery")
				return
			}
		case StatusAssigned, StatusAccepted, StatusPickedUp, StatusInTransit, StatusDelivered:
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
		if !isDeliveryCanceller(&current, utils.GetUserIDFromRequest(r)) {
			utils.RespondWithError(w, http.StatusForbidden, "Only the delivery creator or receiver can cancel this delivery")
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
		type OptionalLocation struct {
			Address string   `json:"address"`
			Lat     *float64 `json:"lat,omitempty"`
			Lng     *float64 `json:"lng,omitempty"`
		}
		var req struct {
			PickupLoc      OptionalLocation `json:"pickup_loc"`
			DropoffLoc     OptionalLocation `json:"dropoff_loc"`
			PickupContact  string           `json:"pickup_contact"`
			DropoffContact string           `json:"dropoff_contact"`
			ReceiverID     string           `json:"receiver_id"`
			Payout         float64          `json:"payout"`
			PackageWeight  float64          `json:"package_weight"`
			VehicleType    string           `json:"vehicle_type"`
			IsFragile      bool             `json:"is_fragile"`
			ExpiresAt      *time.Time       `json:"expires_at"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid request body")
			return
		}
		if len(req.PickupLoc.Address) < 5 || len(req.DropoffLoc.Address) < 5 {
			utils.RespondWithError(w, http.StatusBadRequest, "Pickup and dropoff addresses are required")
			return
		}

		validateOptionalLocation := func(loc OptionalLocation) error {
			if loc.Lat == nil && loc.Lng == nil {
				return nil
			}
			if loc.Lat == nil || loc.Lng == nil {
				return fmt.Errorf("latitude and longitude must be provided together")
			}
			if *loc.Lat < -90 || *loc.Lat > 90 || *loc.Lng < -180 || *loc.Lng > 180 {
				return fmt.Errorf("invalid coordinates")
			}
			if *loc.Lat == 0 && *loc.Lng == 0 {
				return fmt.Errorf("coordinates cannot be (0, 0)")
			}
			return nil
		}
		if err := validateOptionalLocation(req.PickupLoc); err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid pickup coordinates: "+err.Error())
			return
		}
		if err := validateOptionalLocation(req.DropoffLoc); err != nil {
			utils.RespondWithError(w, http.StatusBadRequest, "Invalid dropoff coordinates: "+err.Error())
			return
		}

		pickupLocation := Location{Address: req.PickupLoc.Address}
		if req.PickupLoc.Lat != nil && req.PickupLoc.Lng != nil {
			pickupLocation.Lat = *req.PickupLoc.Lat
			pickupLocation.Lng = *req.PickupLoc.Lng
		}
		dropoffLocation := Location{Address: req.DropoffLoc.Address}
		if req.DropoffLoc.Lat != nil && req.DropoffLoc.Lng != nil {
			dropoffLocation.Lat = *req.DropoffLoc.Lat
			dropoffLocation.Lng = *req.DropoffLoc.Lng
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
			ReceiverID:          strings.TrimSpace(req.ReceiverID),
			TenantID:            GetTenantIDFromContext(ctx),
			Status:              StatusCreated,
			PickupLoc:           pickupLocation,
			DropoffLoc:          dropoffLocation,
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
		for i := range myDeliveries {
			if myDeliveries[i].UserID != userID {
				myDeliveries[i].HandoverOTP = ""
			}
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
		_, err := IsDeliveryParticipant(ctx, app, deliveryID, tenantID, utils.GetUserIDFromRequest(r), GetDriverIDFromContext(ctx))
		if err != nil {
			if err.Error() == "not authorized to access this delivery" {
				utils.RespondWithError(w, http.StatusForbidden, "Not authorized to access this delivery")
			} else {
				utils.RespondWithError(w, http.StatusNotFound, "Delivery not found")
			}
			return
		}

		delivery, err := fetchDeliveryForRead(ctx, app, deliveryID, tenantID)
		if err != nil {
			utils.RespondWithError(w, http.StatusNotFound, "Delivery not found")
			return
		}
		if delivery.UserID != utils.GetUserIDFromRequest(r) {
			delivery.HandoverOTP = ""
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

func isDeliveryCanceller(delivery *Delivery, userID string) bool {
	userID = strings.TrimSpace(userID)
	return userID != "" && (delivery.UserID == userID || delivery.ReceiverID == userID)
}
