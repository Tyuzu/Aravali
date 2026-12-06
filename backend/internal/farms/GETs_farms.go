package farms

import (
	"context"
	"net/http"
	"sort"
	"strings"
	"time"

	"scav/infra"
	"scav/utils"
)

/* ---------------------------------------------------- */
/* Get farms selling a specific crop ID                 */
/* ---------------------------------------------------- */

func GetCropFarms(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()

		cropID := utils.GetParam(r, "cropid")
		skip, limit := utils.ParsePagination(r, 10, 100)
		sortBy := r.URL.Query().Get("sortBy")
		sortOrder := r.URL.Query().Get("sortOrder")
		breedFilter := strings.ToLower(r.URL.Query().Get("breed"))

		crops, err := getCropsByCropID(ctx, app.DB, cropID)
		if err != nil || len(crops) == 0 {
			cropNameQuery := strings.TrimSpace(strings.ReplaceAll(cropID, "_", " "))
			crops, err = getCropsByNameFilter(ctx, app.DB, cropNameQuery)
		}
		if err != nil || len(crops) == 0 {
			utils.RespondWithError(w, http.StatusNotFound, "Crop not found")
			return
		}

		cropName := crops[0].Name
		cropCategory := crops[0].Category

		farmIDs := make([]string, 0, len(crops))
		for _, c := range crops {
			farmIDs = append(farmIDs, c.FarmID)
		}

		farms, err := getFarmsByIDs(ctx, app.DB, farmIDs)
		if err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to fetch farms")
			return
		}

		farmMap := make(map[string]Farm, len(farms))
		for _, f := range farms {
			farmMap[f.FarmID] = f
		}

		listings := make([]CropListing, 0)
		for _, crop := range crops {
			if breedFilter != "" && strings.ToLower(crop.Notes) != breedFilter {
				continue
			}
			if farm, ok := farmMap[crop.FarmID]; ok {
				var harvestDate string
				if crop.HarvestDate != nil {
					harvestDate = crop.HarvestDate.Format(time.RFC3339)
				}

				listings = append(listings, CropListing{
					FarmID:   crop.FarmID,
					CropId:   crop.CropId,
					FarmName: farm.Name,
					Location: farm.Location,
					Breed:    crop.Notes,

					PricePerKg:     crop.Price,
					AvailableQtyKg: crop.Quantity,
					Unit:           crop.Unit,
					HarvestDate:    harvestDate,
					PlantedDate: func() string {
						if crop.PlantedDate.IsZero() {
							return ""
						}
						return crop.PlantedDate.Format(time.RFC3339)
					}(),
					LastSoldAt: func() string {
						if crop.LastSoldAt.IsZero() {
							return ""
						}
						return crop.LastSoldAt.Format(time.RFC3339)
					}(),
					Featured:       crop.Featured,
					OutOfStock:     crop.OutOfStock || crop.Quantity <= 0,
					AvgRating:      farm.AvgRating,
					ReviewCount:    farm.ReviewCount,
					FavoritesCount: farm.FavoritesCount,
					Availability:   farm.Availability,
					Phone:          farm.ContactInfo.Phone,
					InventoryValue: crop.Price * float64(crop.Quantity),
					Tags:           farm.Tags,
					Banner:         crop.Banner,
				})
			}
		}

		sortCropListings(listings, sortBy, sortOrder)

		paginated, page := paginate(listings, skip, limit)

		utils.RespondWithJSON(w, http.StatusOK, map[string]any{
			"success":  true,
			"name":     cropName,
			"category": cropCategory,
			"listings": paginated,
			"total":    len(listings),
			"page":     page,
			"limit":    limit,
		})
	}
}

/* ---------------------------------------------------- */
/* Get farms by crop name (case-insensitive)            */
/* ---------------------------------------------------- */

func GetCropTypeFarms(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()

		cropName := utils.GetParam(r, "cropname")
		if cropName == "" {
			utils.RespondWithError(w, http.StatusBadRequest, "Missing crop name parameter")
			return
		}

		skip, limit := utils.ParsePagination(r, 10, 100)
		sortBy := r.URL.Query().Get("sortBy")
		sortOrder := r.URL.Query().Get("sortOrder")
		breedFilter := strings.ToLower(r.URL.Query().Get("breed"))

		crops, err := getCropsByNameFilter(ctx, app.DB, cropName)
		if err != nil || len(crops) == 0 {
			utils.RespondWithError(w, http.StatusNotFound, "Crop type not found")
			return
		}

		cropCategory := crops[0].Category

		farmIDs := make([]string, 0, len(crops))
		for _, c := range crops {
			farmIDs = append(farmIDs, c.FarmID)
		}

		farms, err := getFarmsByIDs(ctx, app.DB, farmIDs)
		if err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to fetch farms")
			return
		}

		farmMap := make(map[string]Farm, len(farms))
		for _, f := range farms {
			farmMap[f.FarmID] = f
		}

		listings := make([]CropListing, 0)
		for _, crop := range crops {
			if breedFilter != "" && strings.ToLower(crop.Notes) != breedFilter {
				continue
			}
			if farm, ok := farmMap[crop.FarmID]; ok {
				var harvestDate string
				if crop.HarvestDate != nil {
					harvestDate = crop.HarvestDate.Format(time.RFC3339)
				}

				listings = append(listings, CropListing{
					FarmID:   crop.FarmID,
					CropId:   crop.CropId,
					FarmName: farm.Name,
					Location: farm.Location,
					Breed:    crop.Notes,

					PricePerKg:     crop.Price,
					AvailableQtyKg: crop.Quantity,
					Unit:           crop.Unit,
					HarvestDate:    harvestDate,
					PlantedDate: func() string {
						if crop.PlantedDate.IsZero() {
							return ""
						}
						return crop.PlantedDate.Format(time.RFC3339)
					}(),
					LastSoldAt: func() string {
						if crop.LastSoldAt.IsZero() {
							return ""
						}
						return crop.LastSoldAt.Format(time.RFC3339)
					}(),
					Featured:       crop.Featured,
					OutOfStock:     crop.OutOfStock || crop.Quantity <= 0,
					AvgRating:      farm.AvgRating,
					ReviewCount:    farm.ReviewCount,
					FavoritesCount: farm.FavoritesCount,
					Availability:   farm.Availability,
					Phone:          farm.ContactInfo.Phone,
					InventoryValue: crop.Price * float64(crop.Quantity),
					Tags:           farm.Tags,
					Banner:         crop.Banner,
				})
			}
		}

		sortCropListings(listings, sortBy, sortOrder)

		paginated, page := paginate(listings, skip, limit)

		utils.RespondWithJSON(w, http.StatusOK, map[string]any{
			"success":  true,
			"name":     cropName,
			"category": cropCategory,
			"listings": paginated,
			"total":    len(listings),
			"page":     page,
			"limit":    limit,
		})
	}
}

/* ---------------------------------------------------- */
/* Get single farm with crops                           */
/* ---------------------------------------------------- */

func GetFarm(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		id := utils.GetParam(r, "id")

		farm, err := getFarmByID(ctx, app.DB, id)
		if err != nil {
			utils.RespondWithJSON(w, http.StatusNotFound, utils.M{
				"success": false,
				"message": "Farm not found",
			})
			return
		}

		crops, _ := getCropsByFarmID(ctx, app.DB, id)

		farm.Crops = crops

		utils.RespondWithJSON(w, http.StatusOK, utils.M{
			"success": true,
			"farm":    farm,
		})
	}
}

/* ---------------------------------------------------- */
/* Paginated farms with lookup                          */
/* ---------------------------------------------------- */

func GetPaginatedFarms(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()

		skip, limit := utils.ParsePagination(r, 10, 100)
		search := r.URL.Query().Get("search")

		farms, total, err := getPaginatedFarms(ctx, app.DB, search, skip, limit)
		if err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Error fetching farms")
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, map[string]any{
			"success": true,
			"farms":   farms,
			"total":   total,
			"page":    skip/limit + 1,
			"limit":   limit,
		})
	}
}

/* ---------------------------------------------------- */
/* Local helpers                                        */
/* ---------------------------------------------------- */

func sortCropListings(listings []CropListing, sortBy, sortOrder string) {
	switch sortBy {
	case "price":
		sort.Slice(listings, func(i, j int) bool {
			if sortOrder == "desc" {
				return listings[i].PricePerKg > listings[j].PricePerKg
			}
			return listings[i].PricePerKg < listings[j].PricePerKg
		})
	case "breed":
		sort.Slice(listings, func(i, j int) bool {
			if sortOrder == "desc" {
				return listings[i].Breed > listings[j].Breed
			}
			return listings[i].Breed < listings[j].Breed
		})
	}
}

func paginate[T any](items []T, skip, limit int) ([]T, int) {
	total := len(items)
	if skip > total {
		skip = total
	}
	end := skip + limit
	if end > total {
		end = total
	}
	page := skip/limit + 1
	return items[skip:end], page
}
