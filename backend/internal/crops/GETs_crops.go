package crops

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"

	"scav/config"
	"scav/infra"
	"scav/internal/farms"
	"scav/utils"
)

/* ---------------------------------------------------- */
/* Filtered Crops                                       */
/* ---------------------------------------------------- */

func GetFilteredCrops(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		params := r.URL.Query()
		filter := map[string]any{}

		if c := params.Get("category"); c != "" {
			filter["category"] = c
		}
		if region := params.Get("region"); region != "" {
			filter["farmLocation"] = region
		}
		if params.Get("inStock") == "true" {
			filter["quantity"] = map[string]any{"$gt": 0}
		}

		price := map[string]any{}
		if min := utils.ParseFloat(params.Get("minPrice")); min > 0 {
			price["$gte"] = min
		}
		if max := utils.ParseFloat(params.Get("maxPrice")); max > 0 {
			price["$lte"] = max
		}
		if len(price) > 0 {
			filter["price"] = price
		}

		crops, err := findFilteredCrops(ctx, app.DB, filter)
		if err != nil {
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to fetch crops")
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, utils.M{
			"success": true,
			"crops":   crops,
		})
	}
}

/* ---------------------------------------------------- */
/* Pre Crop Catalogue (Redis → DB → CSV)                */
/* ---------------------------------------------------- */

func GetPreCropCatalogue(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()

		const cacheKey = "crop_catalogue"
		var crops []farms.CropCatalogueItem

		/* ------------------------------------------------ */
		/* 1. Cache                                         */
		/* ------------------------------------------------ */

		if data, err := app.Cache.Get(ctx, cacheKey); err == nil && len(data) > 0 {
			if json.Unmarshal(data, &crops) == nil {
				utils.RespondWithJSON(w, http.StatusOK, utils.M{
					"success": true,
					"crops":   crops,
				})
				return
			}
		}

		/* ------------------------------------------------ */
		/* 2. Database                                      */
		/* ------------------------------------------------ */

		if items, err := findCatalogueItems(ctx, app.DB, map[string]any{}); err == nil && len(items) > 0 {
			crops = items
			if jsonBytes, err := json.Marshal(crops); err == nil {
				_ = app.Cache.Set(ctx, cacheKey, jsonBytes, 2*time.Hour)
			}

			utils.RespondWithJSON(w, http.StatusOK, utils.M{
				"success": true,
				"crops":   crops,
			})
			return
		}

		/* ------------------------------------------------ */
		/* 3. CSV fallback                                  */
		/* ------------------------------------------------ */

		file, err := os.Open("data/pre_crop_catalogue.csv")
		if err != nil {
			utils.RespondWithJSON(w, http.StatusInternalServerError, utils.M{
				"success": false,
				"message": "Failed to retrieve catalogue",
			})
			return
		}
		defer file.Close()

		reader := csv.NewReader(file)
		headers, err := reader.Read()
		if err != nil {
			utils.RespondWithJSON(w, http.StatusInternalServerError, utils.M{
				"success": false,
				"message": "Invalid CSV",
			})
			return
		}

		for {
			record, err := reader.Read()
			if err == io.EOF {
				break
			}
			if err != nil || len(record) != len(headers) {
				continue
			}

			item := farms.CropCatalogueItem{}
			for i, h := range headers {
				switch strings.ToLower(h) {
				case "name":
					item.Name = record[i]
				case "category":
					item.Category = record[i]
				case "banner":
					item.Banner = record[i]
				case "stock":
					item.Stock, _ = strconv.Atoi(record[i])
				case "unit":
					item.Unit = record[i]
				case "featured":
					item.Featured = strings.ToLower(record[i]) == "true"
				case "pricerange":
					parts := strings.Split(record[i], "-")
					if len(parts) == 2 {
						min, _ := strconv.Atoi(parts[0])
						max, _ := strconv.Atoi(parts[1])
						item.PriceRange = []int{min, max}
					}
				}
			}

			crops = append(crops, item)
		}

		if jsonBytes, err := json.Marshal(crops); err == nil {
			_ = app.Cache.Set(ctx, cacheKey, jsonBytes, 2*time.Hour)
		}

		utils.RespondWithJSON(w, http.StatusOK, utils.M{
			"success": true,
			"crops":   crops,
		})
	}
}

/* ---------------------------------------------------- */
/* Crop Catalogue (unique by name + catalogueId)        */
/* ---------------------------------------------------- */

func GetCropCatalogue(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()

		allCrops, err := getAllCrops(ctx, app.DB)
		if err != nil {
			utils.RespondWithJSON(w, http.StatusInternalServerError, utils.M{
				"success": false,
				"message": "Failed to fetch crop catalogue",
			})
			return
		}

		seen := make(map[string]bool)
		unique := make([]farms.Crop, 0, len(allCrops))

		for _, c := range allCrops {
			key := strings.ToLower(c.Name + c.CatalogueId)
			if !seen[key] {
				seen[key] = true
				unique = append(unique, c)
			}
		}

		utils.RespondWithJSON(w, http.StatusOK, utils.M{
			"success": true,
			"crops":   unique,
		})
	}
}

type MarketHighlightItem struct {
	ID   string `json:"id"`
	Text string `json:"text"`
}

func GetMarketHighlights(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		empty := map[string][]MarketHighlightItem{
			"activeDeals":   {},
			"seasonalPicks": {},
			"cropTrends":    {},
			"announcements": {},
			"showcase":      {},
		}

		if app == nil || app.DB == nil {
			utils.RespondWithJSON(w, http.StatusOK, empty)
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		crops, err := getAllCrops(ctx, app.DB)
		if err != nil {
			utils.RespondWithJSON(w, http.StatusInternalServerError, utils.M{
				"success": false,
				"message": "Failed to fetch market highlights",
			})
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, buildMarketHighlights(crops))
	}
}

func buildMarketHighlights(crops []farms.Crop) map[string][]MarketHighlightItem {
	payload := map[string][]MarketHighlightItem{
		"activeDeals":   {},
		"seasonalPicks": {},
		"cropTrends":    {},
		"announcements": {},
		"showcase":      {},
	}

	available := make([]farms.Crop, 0, len(crops))
	seen := map[string]bool{}
	for _, crop := range crops {
		name := strings.TrimSpace(crop.Name)
		if name == "" || crop.OutOfStock {
			continue
		}
		key := strings.ToLower(name)
		if !seen[key] {
			seen[key] = true
			available = append(available, crop)
		}
	}

	for _, crop := range available {
		if crop.Discount <= 0 {
			continue
		}
		total := crop.Price
		if crop.Discount < 100 {
			total = crop.Price * (1 - crop.Discount/100)
		}
		payload["activeDeals"] = append(payload["activeDeals"], MarketHighlightItem{
			ID:   "deal-" + crop.CropId,
			Text: fmt.Sprintf("%s is listed at ₹%.2f, %s off (stock: %d %s).", crop.Name, total, formatPercentage(crop.Discount), crop.Quantity, crop.Unit),
		})
		if len(payload["activeDeals"]) == 3 {
			break
		}
	}

	for _, crop := range available {
		if !crop.Featured && crop.HarvestDate == nil {
			continue
		}
		text := fmt.Sprintf("%s is available", crop.Name)
		if crop.HarvestDate != nil {
			text += "; recorded harvest date: " + crop.HarvestDate.Format("02 Jan 2006")
		}
		text += fmt.Sprintf(" (stock: %d %s).", crop.Quantity, crop.Unit)
		payload["seasonalPicks"] = append(payload["seasonalPicks"], MarketHighlightItem{
			ID:   "season-" + crop.CropId,
			Text: text,
		})
		if len(payload["seasonalPicks"]) == 3 {
			break
		}
	}

	for _, crop := range available {
		text := ""
		if len(crop.PriceHistory) >= 2 {
			history := append([]farms.PricePoint(nil), crop.PriceHistory...)
			sort.Slice(history, func(i, j int) bool { return history[i].Date.Before(history[j].Date) })
			latest := history[len(history)-1].Price
			previous := history[len(history)-2].Price
			change := 0.0
			if previous != 0 {
				change = ((latest - previous) / previous) * 100
			}
			text = fmt.Sprintf("%s price changed by %+.1f%% from ₹%.2f to ₹%.2f.", crop.Name, change, previous, latest)
		} else {
			text = fmt.Sprintf("%s has %d %s in current stock at ₹%.2f per %s.", crop.Name, crop.Quantity, crop.Unit, crop.Price, crop.Unit)
		}
		payload["cropTrends"] = append(payload["cropTrends"], MarketHighlightItem{
			ID:   "trend-" + crop.CropId,
			Text: text,
		})
		if len(payload["cropTrends"]) == 3 {
			break
		}
	}

	announcements := append([]farms.Crop(nil), available...)
	sort.Slice(announcements, func(i, j int) bool {
		if announcements[i].UpdatedAt.Equal(announcements[j].UpdatedAt) {
			return announcements[i].CreatedAt.After(announcements[j].CreatedAt)
		}
		return announcements[i].UpdatedAt.After(announcements[j].UpdatedAt)
	})
	for _, crop := range announcements {
		when := crop.UpdatedAt
		if when.IsZero() {
			when = crop.CreatedAt
		}
		text := fmt.Sprintf("%s listing was updated", crop.Name)
		if !when.IsZero() {
			text += " on " + when.Format("02 Jan 2006")
		}
		text += fmt.Sprintf("; %d %s available", crop.Quantity, crop.Unit)
		if crop.FarmName != "" {
			text += " from " + crop.FarmName
		}
		payload["announcements"] = append(payload["announcements"], MarketHighlightItem{
			ID:   "announce-" + crop.CropId,
			Text: text + ".",
		})
		if len(payload["announcements"]) == 3 {
			break
		}
	}

	showcase := append([]farms.Crop(nil), available...)
	sort.SliceStable(showcase, func(i, j int) bool {
		if showcase[i].Featured != showcase[j].Featured {
			return showcase[i].Featured
		}
		return showcase[i].Quantity > showcase[j].Quantity
	})
	for _, crop := range showcase {
		text := crop.Name
		if crop.FarmName != "" {
			text += " by " + crop.FarmName
		}
		text += fmt.Sprintf(" — %d %s listed at ₹%.2f per %s.", crop.Quantity, crop.Unit, crop.Price, crop.Unit)
		payload["showcase"] = append(payload["showcase"], MarketHighlightItem{
			ID:   "showcase-" + crop.CropId,
			Text: text,
		})
		if len(payload["showcase"]) == 3 {
			break
		}
	}

	return payload
}

func formatPercentage(value float64) string {
	if value == float64(int(value)) {
		return strconv.Itoa(int(value)) + "%"
	}
	return strconv.FormatFloat(value, 'f', 1, 64) + "%"
}

/* ---------------------------------------------------- */
/* Crop Types (grouped in application layer)             */
/* ---------------------------------------------------- */

func GetCropTypes(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()

		crops, err := getAllCrops(ctx, app.DB)
		if err != nil {
			utils.RespondWithJSON(w, http.StatusInternalServerError, utils.M{
				"success": false,
				"message": "Failed to fetch crops",
			})
			return
		}

		m := map[string]*Agg{}

		for _, c := range crops {
			a, ok := m[c.Name]
			if !ok {
				m[c.Name] = &Agg{
					Name:     c.Name,
					MinPrice: c.Price,
					MaxPrice: c.Price,
					Unit:     c.Unit,
					Banner:   getCropBanner(strings.ToLower(c.Name)),
				}
				a = m[c.Name]
			}

			if c.Price < a.MinPrice {
				a.MinPrice = c.Price
			}
			if c.Price > a.MaxPrice {
				a.MaxPrice = c.Price
			}
			if c.Quantity > 0 {
				a.AvailableCount++
			}
		}

		result := make([]Agg, 0, len(m))
		for _, v := range m {
			result = append(result, *v)
		}

		utils.RespondWithJSON(w, http.StatusOK, utils.M{
			"success":   true,
			"cropTypes": result,
		})
	}
}

type BazaarMandiDetail struct {
	Market   string  `json:"market"`
	District string  `json:"district"`
	State    string  `json:"state"`
	Min      float64 `json:"min"`
	Modal    float64 `json:"modal"`
	Max      float64 `json:"max"`
	Updated  string  `json:"updated"`
}

type BazaarPriceItem struct {
	Crop     string              `json:"crop"`
	Category string              `json:"category"`
	Market   string              `json:"market"`
	District string              `json:"district"`
	State    string              `json:"state"`
	Min      float64             `json:"min"`
	Modal    float64             `json:"modal"`
	Max      float64             `json:"max"`
	Trend    float64             `json:"trend"`
	Updated  string              `json:"updated"`
	Mandis   []BazaarMandiDetail `json:"mandis"`
}

func guessBazaarCategory(name, category string) string {
	if strings.TrimSpace(category) != "" {
		return strings.TrimSpace(category)
	}

	key := strings.ToLower(name)
	switch {
	case strings.Contains(key, "wheat") || strings.Contains(key, "rice") || strings.Contains(key, "maize") || strings.Contains(key, "corn") || strings.Contains(key, "barley") || strings.Contains(key, "millet"):
		return "Grains"
	case strings.Contains(key, "soy") || strings.Contains(key, "bean") || strings.Contains(key, "lentil") || strings.Contains(key, "pea") || strings.Contains(key, "gram"):
		return "Legumes"
	case strings.Contains(key, "cotton") || strings.Contains(key, "jute") || strings.Contains(key, "coffee") || strings.Contains(key, "tea"):
		return "Oilseeds"
	case strings.Contains(key, "onion") || strings.Contains(key, "tomato") || strings.Contains(key, "potato") || strings.Contains(key, "carrot") || strings.Contains(key, "cabbage"):
		return "Vegetables"
	default:
		return "Other"
	}
}

func medianBazaarPrice(prices []float64) float64 {
	if len(prices) == 0 {
		return 0
	}
	sorted := append([]float64(nil), prices...)
	sort.Float64s(sorted)
	middle := len(sorted) / 2
	if len(sorted)%2 == 1 {
		return sorted[middle]
	}
	return (sorted[middle-1] + sorted[middle]) / 2
}

func bazaarCropTrend(crop farms.Crop) float64 {
	history := append([]farms.PricePoint(nil), crop.PriceHistory...)
	if len(history) < 2 {
		return 0
	}

	sort.Slice(history, func(i, j int) bool {
		return history[i].Date.Before(history[j].Date)
	})
	previous := history[len(history)-2].Price
	latest := history[len(history)-1].Price
	if previous == 0 {
		return 0
	}
	return ((latest - previous) / previous) * 100
}

func bazaarUpdatedAt(t time.Time) string {
	if t.IsZero() {
		return "Live from database"
	}

	delta := time.Since(t)
	switch {
	case delta < time.Minute:
		return "Updated just now"
	case delta < time.Hour:
		return fmt.Sprintf("Updated %d mins ago", int(delta/time.Minute))
	case delta < 24*time.Hour:
		return fmt.Sprintf("Updated %d hours ago", int(delta/time.Hour))
	default:
		return t.Format("02 Jan 2006")
	}
}

func GetBazaarBhav(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()

		if app == nil || app.DB == nil {
			utils.RespondWithJSON(w, http.StatusOK, utils.M{"success": true, "prices": []BazaarPriceItem{}})
			return
		}

		crops, err := getAllCrops(ctx, app.DB)
		if err != nil {
			utils.RespondWithJSON(w, http.StatusInternalServerError, utils.M{
				"success": false,
				"message": "Failed to fetch Bazaar Bhav prices",
			})
			return
		}

		farmIDs := make([]string, 0)
		seenFarmIDs := make(map[string]bool)
		for _, crop := range crops {
			if crop.FarmID != "" && !seenFarmIDs[crop.FarmID] {
				seenFarmIDs[crop.FarmID] = true
				farmIDs = append(farmIDs, crop.FarmID)
			}
		}

		farmMap := make(map[string]farms.Farm)
		if len(farmIDs) > 0 {
			var dbFarms []farms.Farm
			if err := app.DB.FindMany(ctx, config.Collections.FarmsCollection, map[string]any{
				"farmid": map[string]any{"$in": farmIDs},
			}, &dbFarms); err == nil {
				for _, farm := range dbFarms {
					farmMap[farm.FarmID] = farm
				}
			}
		}

		type aggregate struct {
			item       BazaarPriceItem
			prices     []float64
			trends     []float64
			latestTime time.Time
		}
		groups := make(map[string]*aggregate)

		for _, crop := range crops {
			if crop.OutOfStock || crop.Quantity <= 0 || crop.Price <= 0 || strings.TrimSpace(crop.Name) == "" {
				continue
			}

			key := strings.ToLower(strings.TrimSpace(crop.Name))
			farm := farmMap[crop.FarmID]
			market := strings.TrimSpace(farm.Name)
			if market == "" {
				market = strings.TrimSpace(crop.FarmName)
			}
			if market == "" {
				market = "Unknown market"
			}

			district := strings.TrimSpace(farm.Location)
			if district == "" {
				district = strings.TrimSpace(crop.Notes)
			}
			if district == "" {
				district = "Unknown location"
			}

			if groups[key] == nil {
				groups[key] = &aggregate{item: BazaarPriceItem{
					Crop:     strings.TrimSpace(crop.Name),
					Category: guessBazaarCategory(crop.Name, crop.Category),
					Mandis:   []BazaarMandiDetail{},
				}}
			}

			group := groups[key]
			group.prices = append(group.prices, crop.Price)
			group.trends = append(group.trends, bazaarCropTrend(crop))
			if crop.UpdatedAt.After(group.latestTime) {
				group.latestTime = crop.UpdatedAt
			}

			group.item.Mandis = append(group.item.Mandis, BazaarMandiDetail{
				Market:   market,
				District: district,
				State:    "",
				Min:      crop.Price,
				Modal:    crop.Price,
				Max:      crop.Price,
				Updated:  bazaarUpdatedAt(crop.UpdatedAt),
			})
		}

		prices := make([]BazaarPriceItem, 0, len(groups))
		for _, group := range groups {
			item := group.item
			item.Min = group.prices[0]
			item.Max = group.prices[0]
			for _, price := range group.prices {
				if price < item.Min {
					item.Min = price
				}
				if price > item.Max {
					item.Max = price
				}
			}
			item.Modal = medianBazaarPrice(group.prices)
			item.Trend = 0
			for _, trend := range group.trends {
				item.Trend += trend
			}
			if len(group.trends) > 0 {
				item.Trend /= float64(len(group.trends))
			}
			item.Updated = bazaarUpdatedAt(group.latestTime)
			if len(item.Mandis) > 0 {
				item.Market = item.Mandis[0].Market
				item.District = item.Mandis[0].District
				item.State = item.Mandis[0].State
			}
			prices = append(prices, item)
		}

		sort.Slice(prices, func(i, j int) bool {
			return strings.ToLower(prices[i].Crop) < strings.ToLower(prices[j].Crop)
		})

		utils.RespondWithJSON(w, http.StatusOK, utils.M{
			"success": true,
			"prices":  prices,
		})
	}
}
