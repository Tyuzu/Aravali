package storefront

import (
	"context"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"scav/config"
	"scav/infra"
	"scav/internal/auth"
	"scav/internal/farms"
	"scav/internal/verticals/merch"
	"scav/middleware"
	"scav/utils"

	"github.com/julienschmidt/httprouter"
)

func AddStorefrontRoutes(router *httprouter.Router, app *infra.Deps, rateLimiter *middleware.RateLimiter) {
	authMiddleware := middleware.Authenticate(app)
	router.HandlerFunc(http.MethodGet, "/api/v1/storefront/mine", rateLimiter.Limit(authMiddleware(GetMine(app))))
	router.HandlerFunc(http.MethodGet, "/api/v1/storefront/u/:userId", rateLimiter.Limit(GetByUser(app)))
}

func RegisterRoutes(router *httprouter.Router, app *infra.Deps) {
	router.HandlerFunc(http.MethodGet, "/api/v1/storefront/mine", GetMine(app))
	router.HandlerFunc(http.MethodGet, "/api/v1/storefront/:userId", GetByUser(app))
}

func GetMine(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID := utils.GetUserIDFromRequest(r)
		if userID == "" {
			utils.RespondWithJSON(w, http.StatusUnauthorized, map[string]any{"success": false, "error": "unauthorized"})
			return
		}
		serveStorefront(w, r, app, userID, true)
	}
}

func GetByUser(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		identifier := utils.GetParam(r, "userId")
		if identifier == "" {
			utils.RespondWithJSON(w, http.StatusBadRequest, map[string]any{"success": false, "error": "storefront not found"})
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		userID := identifier
		var user auth.User
		if err := app.DB.FindOne(ctx, config.Collections.UserCollection, map[string]any{"userid": identifier}, &user); err != nil {
			user = auth.User{}
			if err := app.DB.FindOne(ctx, config.Collections.UserCollection, map[string]any{"username": identifier}, &user); err != nil {
				utils.RespondWithJSON(w, http.StatusNotFound, map[string]any{"success": false, "error": "storefront not found"})
				return
			}
		}
		if user.UserID != "" {
			userID = user.UserID
		}

		serveStorefront(w, r, app, userID, false)
	}
}

func serveStorefront(w http.ResponseWriter, r *http.Request, app *infra.Deps, userID string, manageMode bool) {
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()

	kindFilter := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("kind")))
	search := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("search")))
	category := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("category")))
	sortBy := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("sort")))

	limit := parsePositiveInt(r.URL.Query().Get("limit"), 20)
	if limit > 100 {
		limit = 100
	}
	page := parsePositiveInt(r.URL.Query().Get("page"), 1)

	items := make([]Item, 0)

	if kindFilter == "" || kindFilter == "all" || kindFilter == "product" || kindFilter == "tool" {
		var products []farms.Product
		filter := map[string]any{"userid": userID}
		if err := app.DB.FindMany(ctx, config.Collections.ProductCollection, filter, &products); err == nil {
			for _, product := range products {
				kind := strings.ToLower(strings.TrimSpace(product.Type))
				if kind != "product" && kind != "tool" {
					continue
				}
				if kindFilter != "" && kindFilter != "all" && kind != kindFilter {
					continue
				}

				image := product.Photo
				if image == "" && len(product.Images) > 0 {
					image = product.Images[0]
				}
				item := Item{
					Kind: kind, ID: product.ProductID, Name: product.Name,
					Description: product.Description, Price: product.Price,
					Discount: product.Discount, Stock: product.Quantity,
					Category: product.Category, SKU: product.SKU, Image: image,
					Images: product.Images, Source: "product", Featured: product.Featured,
				}
				if product.AvailableFrom != nil {
					item.AvailableFrom = product.AvailableFrom.Format("2006-01-02")
				}
				if product.AvailableTo != nil {
					item.AvailableTo = product.AvailableTo.Format("2006-01-02")
				}
				if !product.CreatedAt.IsZero() {
					item.CreatedAt = product.CreatedAt.Format(time.RFC3339)
				}
				if !product.UpdatedAt.IsZero() {
					item.UpdatedAt = product.UpdatedAt.Format(time.RFC3339)
				}
				items = append(items, item)
			}
		}
	}

	if kindFilter == "" || kindFilter == "all" || kindFilter == "merch" {
		var merchItems []merch.Merch
		filter := map[string]any{"userid": userID, "deletedAt": map[string]any{"$exists": false}}
		err := app.DB.FindMany(ctx, config.Collections.MerchCollection, filter, &merchItems)
		if err != nil {
			merchItems = []merch.Merch{}
		}
		for _, merchItem := range merchItems {
			item := Item{
				Kind: "merch", ID: merchItem.MerchID, Name: merchItem.Name,
				Description: merchItem.Description, Price: merchItem.Price,
				Discount: merchItem.Discount, Stock: float64(merchItem.Stock),
				Category: merchItem.Category, SKU: merchItem.SKU,
				Image: merchItem.MerchPhoto, Images: merchItem.Gallery,
				Source: "merch", SourceEntityID: merchItem.EntityID,
				SourceEntityType: merchItem.EntityType,
			}
			if !merchItem.CreatedAt.IsZero() {
				item.CreatedAt = merchItem.CreatedAt.Format(time.RFC3339)
			}
			if !merchItem.UpdatedAt.IsZero() {
				item.UpdatedAt = merchItem.UpdatedAt.Format(time.RFC3339)
			}
			items = append(items, item)
		}
	}

	filtered := items[:0]
	for _, item := range items {
		if search != "" && !strings.Contains(strings.ToLower(item.Name+" "+item.Description+" "+item.Category), search) {
			continue
		}
		if category != "" && !strings.EqualFold(item.Category, category) {
			continue
		}
		if !manageMode && item.Stock <= 0 {
			continue
		}
		filtered = append(filtered, item)
	}
	items = filtered

	counts := Counts{}
	for _, item := range items {
		switch item.Kind {
		case "merch":
			counts.Merch++
		case "product":
			counts.Products++
		case "tool":
			counts.Tools++
		}
	}

	if sortBy == "price_asc" {
		sort.Slice(items, func(i, j int) bool { return items[i].Price < items[j].Price })
	} else if sortBy == "price_desc" {
		sort.Slice(items, func(i, j int) bool { return items[i].Price > items[j].Price })
	} else if sortBy == "name" {
		sort.Slice(items, func(i, j int) bool { return strings.ToLower(items[i].Name) < strings.ToLower(items[j].Name) })
	} else {
		sort.Slice(items, func(i, j int) bool { return items[i].CreatedAt > items[j].CreatedAt })
	}

	total := len(items)
	start := (page - 1) * limit
	if start > total {
		start = total
	}
	end := start + limit
	if end > total {
		end = total
	}

	utils.RespondWithJSON(w, http.StatusOK, Response{
		Owner: map[string]string{"type": "user", "id": userID},
		Items: items[start:end], Total: total, Page: page, Limit: limit, Counts: counts,
	})
}

func parsePositiveInt(value string, fallback int) int {
	parsed, err := strconv.Atoi(strings.TrimSpace(value))
	if err != nil || parsed < 1 {
		return fallback
	}
	return parsed
}
