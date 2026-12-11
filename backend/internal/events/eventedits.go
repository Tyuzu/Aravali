package events

import (
	"context"
	"net/http"
	"scav/config/mqevent"
	"scav/infra"
	"scav/infra/mq"
	"scav/utils"
	log "scav/utils/logger"
	"time"
)

// EditEvent updates an existing event
func EditEvent(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		eventID := utils.GetParam(r, "eventid")
		if eventID == "" {
			http.Error(w, "Missing event ID", http.StatusBadRequest)
			return
		}

		updateFields, err := updateEventFields(r)
		if err != nil {
			log.Printf("Invalid update fields for event %s: %v", eventID, err)
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}

		if err := validateUpdateFields(updateFields); err != nil {
			log.Printf("Validation failed for event %s: %v", eventID, err)
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}

		updateFields["updated_at"] = time.Now().UTC()

		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		if _, err := updateEvent(ctx, app, eventID, updateFields); err != nil {
			log.Printf("Error updating event %s: %v", eventID, err)
			http.Error(w, "Error updating event", http.StatusInternalServerError)
			return
		}

		var updatedEvent Event
		if err := findEventByID(ctx, app, eventID, &updatedEvent); err != nil {
			http.Error(w, "Error retrieving updated event", http.StatusInternalServerError)
			return
		}

		if err := mq.PublishWithMeta(ctx, app.MQ, mqevent.EventUpdatedEvent, mqevent.EventUpdatedPayload{}); err != nil {
			log.Printf("failed to publish event updated event: %v", err)
		}

		utils.RespondWithJSON(w, http.StatusOK, updatedEvent)
	}
}

// DeleteEvent deletes an event and its related data
func DeleteEvent(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		eventID := utils.GetParam(r, "eventid")
		if eventID == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Missing event ID")
			return
		}

		userID := utils.GetUserIDFromRequest(r)
		if userID == "" {
			utils.RespondWithError(w, http.StatusUnauthorized, "Authentication required")
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		var existing Event
		if err := findEventByID(ctx, app, eventID, &existing); err != nil {
			utils.RespondWithError(w, http.StatusNotFound, "Event not found")
			return
		}
		if existing.CreatorID != userID {
			utils.RespondWithError(w, http.StatusForbidden, "Only the event creator can delete this event")
			return
		}

		deleted, err := deleteEvent(ctx, app, eventID)
		if err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to delete event")
			return
		}
		if deleted == 0 {
			utils.RespondWithError(w, http.StatusNotFound, "Event not found")
			return
		}

		if err := mq.PublishWithMeta(ctx, app.MQ, mqevent.EventDeletedEvent, mqevent.EventDeletedPayload{}); err != nil {
			log.Printf("failed to publish event deleted event: %v", err)
		}

		utils.RespondWithJSON(w, http.StatusOK, map[string]any{"eventid": eventID, "deleted": true})
	}
}
