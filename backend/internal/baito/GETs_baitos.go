package baito

import (
	"context"
	"errors"
	"net/http"

	"go.mongodb.org/mongo-driver/mongo"

	"scav/infra"
	"scav/utils"
	"scav/utils/logger"
	log "scav/utils/logger"
)

/* -------------------- Helpers -------------------- */

func enrichBaitoApplicationCount(ctx *context.Context, app *infra.Deps, baito *Baito) error {
	count, err := countApplicationsForBaito(*ctx, app, baito.BaitoId)
	if err != nil {
		return err
	}

	baito.ApplicationCount = int(count)
	return nil
}

func respondBaitos(w http.ResponseWriter, baitos []BaitosResponse) {
	if baitos == nil {
		baitos = []BaitosResponse{}
	}
	utils.RespondWithJSON(w, http.StatusOK, baitos)
}

func enrichBaitoEmployer(ctx *context.Context, app *infra.Deps, baito *Baito) {
	if baito.OwnerID == "" {
		return
	}

	var user struct {
		Name       string `bson:"name"`
		Username   string `bson:"username"`
		Avatar     string `bson:"avatar"`
		IsVerified bool   `bson:"is_verified"`
	}

	if err := app.DB.FindOne(*ctx, UsersCollection, map[string]any{"userid": baito.OwnerID}, &user); err != nil {
		return
	}

	displayName := user.Name
	if displayName == "" {
		displayName = user.Username
	}
	if displayName == "" {
		displayName = "Anonymous Employer"
	}

	baito.Employer = &BaitoEmployer{
		Name:     displayName,
		Avatar:   user.Avatar,
		Verified: user.IsVerified,
	}
}

func enrichBaitoAppliedState(ctx *context.Context, app *infra.Deps, baito *Baito, userID string) {
	if userID == "" || baito.BaitoId == "" {
		return
	}

	var application BaitoApplication
	if err := app.DB.FindOne(*ctx, BaitoAppCollection, map[string]any{
		"baitoid": baito.BaitoId,
		"userid":  userID,
	}, &application); err != nil {
		return
	}

	submittedAt := application.SubmittedAt
	if submittedAt.IsZero() {
		submittedAt = application.LegacySubmittedAt
	}
	if submittedAt.IsZero() {
		return
	}

	baito.Applied = true
	baito.AppliedAt = &submittedAt
}

/* -------------------- Handlers -------------------- */

func GetLatestBaitos(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()

		baitos, err := findLatestBaitosFromDB(ctx, app, map[string]any{}, 20)
		if err != nil {
			logger.Printf("DB error: %v", err)
			utils.RespondWithError(w, http.StatusInternalServerError, "Database error")
			return
		}

		respondBaitos(w, baitos)
	}
}

func GetRelatedBaitos(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()

		category := r.URL.Query().Get("category")
		exclude := r.URL.Query().Get("exclude")

		filter := map[string]any{}
		if category != "" {
			filter["category"] = category
		}
		if exclude != "" {
			filter["baitoid_ne"] = exclude
		}

		baitos, err := findRelatedBaitosFromDB(ctx, app, filter, 10)
		if err != nil {
			logger.Printf("DB error: %v", err)
			utils.RespondWithError(w, http.StatusInternalServerError, "Database error")
			return
		}

		// fallback if none found
		if len(baitos) == 0 {
			fallback := map[string]any{}
			if exclude != "" {
				fallback["baitoid_ne"] = exclude
			}

			baitos, _ = findRelatedBaitosFromDB(ctx, app, fallback, 10)
		}

		respondBaitos(w, baitos)
	}
}
func GetBaitoByID(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		id := utils.GetParam(r, "baitoid")

		b, err := findBaitoByIDFromDB(ctx, app, id)
		if err != nil {
			logger.Printf("DB error: %v", err)
			utils.RespondWithError(w, http.StatusInternalServerError, "Database error")
			return
		}

		// Check if zero-value struct was returned by repository layer
		if b.BaitoId == "" {
			utils.RespondWithError(w, http.StatusNotFound, "Not found")
			return
		}

		if err := enrichBaitoApplicationCount(&ctx, app, &b); err != nil {
			logger.Printf("Failed to count applications for baito %s: %v", id, err)
		}
		enrichBaitoEmployer(&ctx, app, &b)

		userID := utils.GetUserIDFromRequest(r)
		enrichBaitoAppliedState(&ctx, app, &b, userID)

		utils.RespondWithJSON(w, http.StatusOK, b)
	}
}

func GetMyBaitos(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		userID := utils.GetUserIDFromRequest(r)

		baitos, err := findMyBaitosFromDB(ctx, app, userID)
		if err != nil {
			log.Printf("DB error: %v", err)
			utils.RespondWithError(w, http.StatusInternalServerError, "Database error")
			return
		}
		for i := range baitos {
			count, countErr := countApplicationsForBaito(ctx, app, baitos[i].BaitoId)
			if countErr != nil {
				log.Printf("Failed to count applications for baito %s: %v", baitos[i].BaitoId, countErr)
				utils.RespondWithError(w, http.StatusInternalServerError, "Failed to load application counts")
				return
			}
			baitos[i].ApplicationCount = int(count)
		}

		respondBaitos(w, baitos)
	}
}

func GetBaitoApplicants(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		baitoID := utils.GetParam(r, "baitoid")
		baito, err := findBaitoByIDFromDB(ctx, app, baitoID)
		if err != nil {
			if errors.Is(err, mongo.ErrNoDocuments) {
				utils.RespondWithError(w, http.StatusNotFound, "Baito not found")
				return
			}
			log.Printf("DB error loading baito %s: %v", baitoID, err)
			utils.RespondWithError(w, http.StatusInternalServerError, "Database error")
			return
		}
		userID := utils.GetUserIDFromRequest(r)
		if userID == "" || baito.OwnerID != userID {
			utils.RespondWithError(w, http.StatusForbidden, "You can only view applicants for your own baitos")
			return
		}

		results, err := findBaitoApplicantsFromDB(ctx, app, baitoID)
		if err != nil {
			log.Printf("DB error: %v", err)
			utils.RespondWithError(w, http.StatusInternalServerError, "Database error")
			return
		}
		for i := range results {
			username, _ := results[i]["username"].(string)
			if username != "" {
				continue
			}
			userID, _ := results[i]["userid"].(string)
			if userID == "" {
				continue
			}
			var user struct {
				Username string `bson:"username"`
			}
			if err := app.DB.FindOne(ctx, UsersCollection, map[string]any{"userid": userID}, &user); err == nil {
				results[i]["username"] = user.Username
			}
		}

		utils.RespondWithJSON(w, http.StatusOK, results)
	}
}

func GetMyApplications(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		userID := utils.GetUserIDFromRequest(r)

		results, err := findMyApplicationsFromDB(ctx, app, userID)
		if err != nil {
			logger.Printf("Aggregate error: %v", err)
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to fetch applications")
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, results)
	}
}
