package home

import (
	"context"
	"math/rand"
	"net/http"
	log "scav/utils/logger"
	"strconv"
	"time"

	"scav/config"
	"scav/infra"
	"scav/utils"

	"go.mongodb.org/mongo-driver/bson"
)

// HomeCard response type
type HomeCard struct {
	Banner      string `json:"banner,omitempty" bson:"-"`
	Title       string `json:"title" bson:"title"`
	Description string `json:"description" bson:"description"`
	Href        string `json:"href" bson:"-"`
}

// categoryProjection returns collection name and projection function
func categoryProjection(category string) (string, func(map[string]any) HomeCard) {
	switch category {
	case "Places":
		return "places", func(doc map[string]any) HomeCard {
			id, _ := doc["placeid"].(string)
			banner, _ := doc["banner"].(string)
			title, _ := doc["name"].(string)
			desc, _ := doc["description"].(string)

			return HomeCard{
				Banner:      banner,
				Title:       title,
				Description: desc,
				Href:        "/place/" + id,
			}
		}

	case "Events":
		return "events", func(doc map[string]any) HomeCard {
			id, _ := doc["eventid"].(string)
			banner, _ := doc["banner"].(string)
			title, _ := doc["title"].(string)
			desc, _ := doc["description"].(string)

			return HomeCard{
				Banner:      banner,
				Title:       title,
				Description: desc,
				Href:        "/event/" + id,
			}
		}

	case "Baitos":
		return "baitos", func(doc map[string]any) HomeCard {
			id, _ := doc["baitoid"].(string)
			banner, _ := doc["banner"].(string)
			title, _ := doc["title"].(string)
			desc, _ := doc["description"].(string)

			return HomeCard{
				Banner:      banner,
				Title:       title,
				Description: desc,
				Href:        "/baito/" + id,
			}
		}

	case "Products":
		return "products", func(doc map[string]any) HomeCard {
			id, _ := doc["productid"].(string)

			banner := ""
			if arr, ok := doc["imageUrls"].(bson.A); ok && len(arr) > 0 {
				if s, ok := arr[0].(string); ok {
					banner = s
				}
			}

			title, _ := doc["name"].(string)
			desc, _ := doc["description"].(string)

			return HomeCard{
				Banner:      banner,
				Title:       title,
				Description: desc,
				Href:        "/product/" + id,
			}
		}

	case "Posts":
		return config.Collections.BlogPostsCollection, func(doc map[string]any) HomeCard {
			id, _ := doc["postid"].(string)
			banner, _ := doc["thumb"].(string)
			title, _ := doc["title"].(string)
			desc, _ := doc["content"].(string)

			return HomeCard{
				Banner:      banner,
				Title:       title,
				Description: desc,
				Href:        "/post/" + id,
			}
		}

	default:
		return "", nil
	}
}

func HomeCardsHandler(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		reqID := r.Header.Get("X-Request-Id")
		if reqID == "" {
			reqID = strconv.FormatInt(time.Now().UnixNano(), 36) + "-" + strconv.FormatInt(rand.Int63(), 36)
		}

		w.Header().Set("X-Request-Id", reqID)
		w.Header().Set("Content-Type", "application/json")

		category := r.URL.Query().Get("category")
		skip, limit := utils.ParsePagination(r, 20, 20)

		cards, err := fetchHomeCardsFromDB(ctx, app, category, skip, limit)
		if err != nil {
			log.Println("Find error:", err, "req_id:", reqID)
			w.Header().Set("X-Error-Request-Id", reqID)
			utils.RespondWithError(w, http.StatusInternalServerError, "Failed to fetch home cards")
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, cards)
	}
}
