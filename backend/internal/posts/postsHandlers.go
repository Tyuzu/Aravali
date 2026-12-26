package posts

import (
	"encoding/json"
	"net/http"
	"scav/config"
	"scav/config/mqevent"
	"scav/infra"
	"scav/infra/mq"
	"scav/utils"
	"time"

	"github.com/google/uuid"
)

// RegisterRoutes sets up HTTP routes for the posts package.

func CreateOrUpdatePost(
	w http.ResponseWriter,
	r *http.Request,
	isEdit bool,
	app *infra.Deps,
) {
	ctx := r.Context()

	userID, ok := ctx.Value(config.UserIDKey).(string)
	if !ok || userID == "" {
		utils.RespondWithError(w, http.StatusUnauthorized, "Unauthorized")
		return
	}

	var postID string

	if isEdit {
		postID = utils.GetParam(r, "id")

		if postID == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Post ID required")
			return
		}
	}

	input, err := parsePostInput(r)
	if err != nil {
		utils.RespondWithError(w, http.StatusBadRequest, "Invalid form data")
		return
	}

	if !isValidPostType(input.Type) {
		utils.RespondWithError(w, http.StatusBadRequest, "Invalid post type")
		return
	}

	if input.Title == "" ||
		input.Category == "" ||
		input.Subcategory == "" ||
		len(input.Blocks) == 0 {
		utils.RespondWithError(w, http.StatusBadRequest, "Missing required fields")
		return
	}

	var refPtr *string

	if requiresReference(input.Category, input.Subcategory) {
		if input.ReferenceID == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Reference ID required")
			return
		}

		refPtr = &input.ReferenceID
	}

	now := time.Now()

	if isEdit {
		filter := map[string]any{
			"postid":    postID,
			"createdBy": userID,
		}

		update := map[string]any{
			"type":        input.Type,
			"title":       input.Title,
			"category":    input.Category,
			"subcategory": input.Subcategory,
			"referenceId": refPtr,
			"blocks":      input.Blocks,
			"hashtags":    input.Hashtags,
			"thumb":       pickThumb(input.Blocks),
			"updatedAt":   now,
		}

		if _, err := UpdatePostByFilter(
			ctx,
			app,
			filter,
			update,
		); err != nil {
			utils.RespondWithError(
				w,
				http.StatusInternalServerError,
				"Failed to update post",
			)
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, map[string]any{
			"postid": postID,
		})
		return
	}

	post := BlogPost{
		PostID:      uuid.NewString(),
		Type:        input.Type,
		Title:       input.Title,
		Category:    input.Category,
		Subcategory: input.Subcategory,
		ReferenceID: refPtr,
		Blocks:      input.Blocks,
		Thumb:       pickThumb(input.Blocks),
		CreatedBy:   userID,
		CreatedAt:   now,
		UpdatedAt:   now,
		Hashtags:    input.Hashtags,
		Username:    utils.GetUsernameFromRequest(r),
	}

	if err := InsertPost(
		ctx,
		app,
		post,
	); err != nil {
		utils.RespondWithError(
			w,
			http.StatusInternalServerError,
			"Failed to create post",
		)
		return
	}

	mqpayload, _ := json.Marshal(mqevent.BlogPostUpdatedPayload{})

	_ = mq.PublishWithMeta(ctx, app.MQ, mqevent.BlogPostUpdatedEvent, mqpayload)

	utils.RespondWithJSON(w, http.StatusOK, map[string]any{
		"postid": post.PostID,
	})
}

func CreatePost(app *infra.Deps) http.HandlerFunc {
	return func(
		w http.ResponseWriter,
		r *http.Request,
	) {
		CreateOrUpdatePost(w, r, false, app)
	}
}

func UpdatePost(app *infra.Deps) http.HandlerFunc {
	return func(
		w http.ResponseWriter,
		r *http.Request,
	) {
		CreateOrUpdatePost(w, r, true, app)
	}
}

func DeletePost(app *infra.Deps) http.HandlerFunc {
	return func(
		w http.ResponseWriter,
		r *http.Request,
	) {
		ctx := r.Context()

		userID := utils.GetUserIDFromRequest(r)
		postID := utils.GetParam(r, "id")

		if postID == "" {
			utils.RespondWithError(
				w,
				http.StatusBadRequest,
				"Post ID required",
			)
			return
		}

		filter := map[string]any{
			"postid":    postID,
			"createdBy": userID,
		}

		_, err := DeletePostByFilter(
			ctx,
			app,
			filter,
		)
		if err != nil {
			utils.RespondWithError(
				w,
				http.StatusInternalServerError,
				"Failed to delete post",
			)
			return
		}

		mqpayload, _ := json.Marshal(mqevent.BlogPostDeletedPayload{})

		_ = mq.PublishWithMeta(ctx, app.MQ, mqevent.BlogPostDeletedEvent, mqpayload)

		utils.RespondWithJSON(w, http.StatusOK, map[string]any{
			"postid":  postID,
			"deleted": true,
		})
	}
}
