package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	"scav/config"
	"scav/infra"
	"scav/internal/auth"
	"scav/internal/baito"
	"scav/internal/events"
	"scav/internal/farms"
	"scav/internal/places"
	"scav/internal/posts"
	"scav/internal/recipes"
	"scav/internal/vendors"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo/options"
)

const demoUserID = "demo_user_seed"

type seedRecord struct {
	collection string
	key        string
	document   any
}

func main() {
	apply := flag.Bool("apply", false, "write the dummy records (without this flag, only show the plan)")
	databaseName := flag.String("db", envOr("MONGO_DB", "eventdb"), "MongoDB database name")
	flag.Parse()

	if strings.TrimSpace(*databaseName) == "" {
		log.Fatal("database name cannot be empty")
	}
	if isProduction() {
		log.Fatal("refusing to seed when ENV is production")
	}

	now := time.Now().UTC()
	plan := buildPlan(now, auth.User{})
	if !*apply {
		printPlan(*databaseName, plan)
		fmt.Println("Dry run only. Add -apply to write records.")
		return
	}

	password := os.Getenv("SEED_DEMO_PASSWORD")
	if strings.TrimSpace(password) == "" {
		log.Fatal("set SEED_DEMO_PASSWORD before applying; no password is stored in this source file")
	}
	user, err := auth.BuildUser(auth.SignUpRequest{
		Username: "demo_grower",
		Email:    "demo-grower@example.invalid",
		Password: password,
	})
	if err != nil {
		log.Fatalf("build demo user: %v", err)
	}
	user.UserID = demoUserID
	user.Name = "Demo Grower"
	user.Bio = "A fictional account for local development data."
	user.Avatar = ""
	plan = buildPlan(now, user)

	uri := envOr("MONGO_URI", "mongodb://localhost:27017")
	client, database, err := infra.NewMongo(uri, *databaseName)
	if err != nil {
		log.Fatalf("connect to MongoDB: %v", err)
	}
	defer func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := client.Disconnect(ctx); err != nil {
			log.Printf("disconnect MongoDB: %v", err)
		}
	}()

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	for _, record := range plan {
		doc, err := documentWithSeedKey(record)
		if err != nil {
			log.Fatalf("prepare %s/%s: %v", record.collection, record.key, err)
		}
		result, err := database.Collection(record.collection).UpdateOne(
			ctx,
			bson.M{"seed_key": record.key},
			bson.M{"$setOnInsert": doc},
			options.Update().SetUpsert(true),
		)
		if err != nil {
			log.Fatalf("seed %s/%s: %v", record.collection, record.key, err)
		}
		if result.UpsertedCount == 1 {
			fmt.Printf("inserted %s/%s\n", record.collection, record.key)
		} else {
			fmt.Printf("kept existing %s/%s\n", record.collection, record.key)
		}
	}
	fmt.Printf("Seed complete in database %q. Existing marked records were left unchanged.\n", *databaseName)
}

func buildPlan(now time.Time, user auth.User) []seedRecord {
	plan := make([]seedRecord, 0, 12)
	if user.UserID != "" {
		plan = append(plan, seedRecord{config.Collections.UserCollection, "demo-user", user})
	} else {
		plan = append(plan, seedRecord{config.Collections.UserCollection, "demo-user", auth.User{UserID: demoUserID}})
	}

	farmID := "demo_farm_organic_garden"
	cropID := "demo_crop_tomatoes"
	placeID := "demo_place_community_garden"
	eventID := "demo_event_harvest_day"

	plan = append(plan,
		seedRecord{config.Collections.FarmsCollection, "demo-farm", farms.Farm{
			FarmID: farmID, Name: "Demo Organic Garden", Location: "Chandigarh, India",
			Latitude: 30.7333, Longitude: 76.7794,
			Description: "A fictional small farm for exploring the marketplace.", Owner: "Demo Grower",
			Contact: "demo-grower@example.invalid", ContactInfo: farms.ContactInfo{Email: "demo-grower@example.invalid"},
			Availability: farms.WeeklyAvailability{"Saturday": {Enabled: true, From: "09:00", To: "15:00"}},
			Tags:         []string{"organic", "local", "vegetables"}, Crops: []farms.Crop{},
			CreatedBy: demoUserID, CreatedAt: now, UpdatedAt: now,
		}},
		seedRecord{config.Collections.CropsCollection, "demo-crop-tomatoes", farms.Crop{
			Name: "Heirloom Tomatoes", CropId: cropID, Price: 120, Quantity: 40, Unit: "kg",
			Category: "Vegetables", Featured: true, FarmID: farmID, FarmName: "Demo Organic Garden",
			CreatedBy: demoUserID, CreatedAt: now, UpdatedAt: now,
		}},
		seedRecord{config.Collections.CropsCollection, "demo-crop-spinach", farms.Crop{
			Name: "Baby Spinach", CropId: "demo_crop_spinach", Price: 60, Quantity: 25, Unit: "bunch",
			Category: "Leafy greens", FarmID: farmID, FarmName: "Demo Organic Garden",
			CreatedBy: demoUserID, CreatedAt: now, UpdatedAt: now,
		}},
		seedRecord{config.Collections.PlacesCollection, "demo-place", places.Place{
			PlaceID: placeID, Name: "Community Garden Pavilion", ShortDesc: "A neighborhood gathering space",
			Description: "A fictional venue for demo events.", Place: "Chandigarh", Address: "Sector 17, Chandigarh",
			CreatedBy: demoUserID, OrganizerName: "Demo Grower", OrganizerContact: "demo-grower@example.invalid",
			Category: "Community", Status: places.PlaceStatusActive, City: "Chandigarh", Country: "India",
			Location: places.Coordinates{Latitude: 30.7333, Longitude: 76.7794}, Tags: []string{"garden", "community"},
			CreatedAt: now, UpdatedAt: now,
		}},
		seedRecord{config.Collections.EventsCollection, "demo-event", events.Event{
			EventID: eventID, Title: "Demo Harvest Day", Description: "A fictional farm open day with seasonal produce.",
			Date: now.AddDate(0, 0, 14), PlaceID: placeID, PlaceName: "Community Garden Pavilion",
			Location: "Chandigarh, India", Coords: events.Coordinates{Latitude: 30.7333, Longitude: 76.7794},
			CreatorID: demoUserID, StartDateTime: now.AddDate(0, 0, 14).Add(10 * time.Hour),
			EndDateTime: now.AddDate(0, 0, 14).Add(15 * time.Hour), Category: "Community",
			Status: "published", Tags: []string{"farm", "harvest", "community"}, CreatedAt: now, UpdatedAt: now,
			OrganizerName: "Demo Grower", OrganizerContact: "demo-grower@example.invalid",
		}},
		seedRecord{config.Collections.ProductCollection, "demo-product", farms.Product{
			ProductID: "demo_product_seedling_starter", UserID: demoUserID, Name: "Herb Seedling Starter Kit",
			Description: "A fictional starter kit for a windowsill herb garden.", Price: 199, Unit: "kit",
			Images: []string{}, Category: "Gardening", Quantity: 12, Type: "physical", Featured: true,
			SKU: "DEMO-HERB-KIT", CreatedAt: now, UpdatedAt: now,
		}},
		seedRecord{config.Collections.RecipeCollection, "demo-recipe", recipes.Recipe{
			RecipeId: "demo_recipe_tomato_salad", UserID: demoUserID, Title: "Garden Tomato Salad",
			Description: "A simple seasonal salad using fresh tomatoes and herbs.", CookTime: "15 minutes",
			Cuisine: "Seasonal", Dietary: []string{"vegetarian"}, PortionSize: "2 servings", Season: "Summer",
			Tags: []string{"tomato", "quick", "garden"}, Images: []string{},
			Ingredients: []recipes.Ingredient{{Name: "Heirloom tomatoes", ItemID: cropID, Type: "crop", Quantity: 3, Unit: "pieces"},
				{Name: "Fresh herbs", Type: "ingredient", Quantity: 1, Unit: "handful"}},
			Steps:      []string{"Slice the tomatoes.", "Add chopped herbs and a little olive oil.", "Season and serve."},
			Difficulty: "easy", Servings: 2, CreatedAt: now.Unix(),
		}},
		seedRecord{config.Collections.FeedPostsCollection, "demo-post", posts.Post{
			PostID: "demo_post_harvest_notes", Title: "Notes from the demo garden", Category: "Farming",
			Subcategory: "Updates", Tags: []string{"garden", "seasonal"}, CreatedAt: now, CreatedBy: demoUserID,
		}},
		seedRecord{config.Collections.VendorCollection, "demo-vendor", vendors.Vendor{
			VendorID: "demo_vendor_garden_events", UserID: demoUserID, Name: "Demo Garden Events",
			Category: "Event setup", Description: "A fictional vendor profile for development data.",
			Email: "demo-vendor@example.invalid", Location: "Chandigarh, India", Available: true,
			CreatedAt: now, UpdatedAt: now,
		}},
		seedRecord{config.Collections.BaitoCollection, "demo-baito", baito.Baito{
			BaitoId: "demo_baito_garden_helper", EntityType: "farm", EntityID: farmID,
			Title: "Weekend Garden Helper", Description: "Help with a fictional community garden harvest.",
			Category: "Agriculture", SubCategory: "Harvest", Location: "Chandigarh, India", Wage: "₹500/day",
			Phone: "+910000000000", Requirements: "No experience required", Images: []string{},
			WorkHours: "Saturday, 09:00–15:00", Email: "demo-grower@example.invalid", Tags: []string{"farm", "weekend"},
			CreatedAt: now, UpdatedAt: now, OwnerID: demoUserID,
		}},
	)
	return plan
}

func documentWithSeedKey(record seedRecord) (bson.M, error) {
	encoded, err := bson.Marshal(record.document)
	if err != nil {
		return nil, err
	}
	var document bson.M
	if err := bson.Unmarshal(encoded, &document); err != nil {
		return nil, err
	}
	document["seed_key"] = record.key
	return document, nil
}

func printPlan(databaseName string, records []seedRecord) {
	counts := make(map[string]int)
	for _, record := range records {
		counts[record.collection]++
	}
	fmt.Printf("Dummy-data plan for MongoDB database %q (no writes):\n", databaseName)
	for collection, count := range counts {
		fmt.Printf("  %-12s %d record(s)\n", collection, count)
	}
	fmt.Println("Includes a local demo user, farm/crops, event/place, product, recipe, post, vendor, and job listing.")
}

func envOr(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

func isProduction() bool {
	env := strings.ToLower(strings.TrimSpace(os.Getenv("ENV")))
	return env == "production" || env == "prod"
}
