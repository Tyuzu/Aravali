package reports

import (
	"net/http"
	"strings"

	"scav/infra"
	"scav/utils"
)

func GetReportsForMod(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()

		status := strings.TrimSpace(r.URL.Query().Get("status"))
		filter := map[string]any{}

		if status == "" || status == "pending" {
			filter["status"] = "pending"
		} else if status != "all" {
			filter["status"] = status
		}

		var reports []Report
		err := FindReports(ctx, app, filter, &reports)
		if err != nil {
			http.Error(w, `{"error":"Failed to fetch reports"}`, http.StatusInternalServerError)
			return
		}

		if reports == nil {
			reports = []Report{}
		}

		utils.RespondWithJSON(w, http.StatusOK, reports)
	}
}
