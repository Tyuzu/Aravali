package admin

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"scav/config"
	"scav/config/mqevent"
	"scav/infra"
	"scav/infra/mq"
	"scav/utils"
)

var moderatorApplicationsCollection = config.Collections.ModeratorApplications

// Sentinel business errors
var (
	ErrMissingRequiredFields = errors.New("missing required fields")
	ErrAlreadyApplied        = errors.New("you have already applied to be a moderator")
	ErrModAppNotFound        = errors.New("application not found or update failed")
)

// Helper Types
type ModeratorApplication struct {
	ID        string    `json:"id" bson:"id"`
	UserID    string    `json:"userid" bson:"userid"`
	Reason    string    `json:"reason" bson:"reason"`
	Status    string    `json:"status" bson:"status"`
	CreatedAt time.Time `json:"created_at" bson:"created_at"`
	UpdatedAt time.Time `json:"updated_at" bson:"updated_at"`
}

type ApplyModeratorPayload struct {
	UserID string `json:"userid"`
	Reason string `json:"reason"`
}

// ============================================================================
// Business Logic / Services
// ============================================================================

func ProcessApplyModerator(ctx context.Context, app *infra.Deps, payload ApplyModeratorPayload) (*ModeratorApplication, error) {
	userID := strings.TrimSpace(payload.UserID)
	reason := strings.TrimSpace(payload.Reason)

	if userID == "" || reason == "" {
		return nil, ErrMissingRequiredFields
	}

	var existing ModeratorApplication
	if err := FindModeratorApplicationByUser(ctx, app.DB, userID, &existing); err == nil {
		return nil, ErrAlreadyApplied
	}

	now := time.Now().UTC()
	appx := ModeratorApplication{
		ID:        "mod_" + utils.GenerateRandomString(16),
		UserID:    userID,
		Reason:    reason,
		Status:    "pending",
		CreatedAt: now,
		UpdatedAt: now,
	}

	if err := InsertModeratorApplication(ctx, app.DB, appx); err != nil {
		return nil, err
	}

	mqpayload, _ := json.Marshal(mqevent.AppliedForModeratorRolePayload{})
	_ = mq.PublishWithMeta(ctx, app.MQ, mqevent.AppliedForModeratorRoleEvent, mqpayload)

	return &appx, nil
}

func FetchModeratorApplications(ctx context.Context, app *infra.Deps, status string) ([]ModeratorApplication, error) {
	filter := map[string]any{}
	if status != "" {
		filter["status"] = status
	}

	var applications []ModeratorApplication
	if err := ListModeratorApplicationsDB(ctx, app.DB, filter, &applications); err != nil {
		return nil, err
	}

	return applications, nil
}

func ProcessApproveModerator(ctx context.Context, app *infra.Deps, id string) error {
	var application ModeratorApplication
	if err := GetModeratorApplicationByID(ctx, app.DB, id, &application); err != nil {
		return ErrModAppNotFound
	}

	var user struct {
		Role []string `json:"role" bson:"role"`
	}
	if err := GetUserRoles(ctx, app.DB, application.UserID, &user); err != nil {
		return ErrModAppNotFound
	}

	user.Role = MergeRoleList(user.Role, "moderator")
	if _, err := UpdateUserRoles(ctx, app.DB, application.UserID, user.Role); err != nil {
		return err
	}

	now := time.Now().UTC()
	if _, err := UpdateModeratorApplicationStatus(ctx, app.DB, id, "approved"); err != nil {
		return ErrModAppNotFound
	}

	mqpayload, _ := json.Marshal(mqevent.ApprovedModeratorRoleRequestPayload{
		ApplicationID: id,
		ApprovedAt:    now,
	})
	_ = mq.PublishWithMeta(ctx, app.MQ, mqevent.ApprovedModeratorRoleRequestEvent, mqpayload)

	return nil
}

func ProcessRejectModerator(ctx context.Context, app *infra.Deps, id string) error {
	now := time.Now().UTC()
	if _, err := UpdateModeratorApplicationStatus(ctx, app.DB, id, "rejected"); err != nil {
		return ErrModAppNotFound
	}

	mqpayload, _ := json.Marshal(mqevent.RejectedModeratorRoleRequestPayload{
		ApplicationID: id,
		RejectedAt:    now,
	})
	_ = mq.PublishWithMeta(ctx, app.MQ, mqevent.RejectedModeratorRoleRequestEvent, mqpayload)

	return nil
}
