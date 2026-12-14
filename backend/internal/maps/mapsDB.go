package maps

import (
	"context"
	"hash/fnv"
	"math"
	"sort"
	"strings"

	"scav/config"
	"scav/infra"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo/options"
)

const (
	mapMarkersCollection        = "map_markers"
	mapTerritoriesCollection    = "territories"
	playerMapProgressCollection = "player_map_progress"
)

type MapsDB struct {
	app *infra.Deps
}

func NewMapsDB(app *infra.Deps) *MapsDB {
	return &MapsDB{app: app}
}

func (d *MapsDB) LoadMapConfig(ctx context.Context, entity string) (MapConfig, error) {
	var cfg MapConfig
	if d == nil || d.app == nil || d.app.DB == nil {
		return cfg, infraDBUnavailable
	}

	err := d.app.DB.FindOne(ctx, config.Collections.MapsCollection, bson.M{"entity": entity}, &cfg)
	return cfg, err
}

func (d *MapsDB) LoadMarkers(ctx context.Context, entity, query string) ([]LocationMarker, error) {
	markers := make([]LocationMarker, 0)
	if d == nil || d.app == nil || d.app.DB == nil {
		return markers, infraDBUnavailable
	}

	filter := bson.M{"entity": entity}
	query = strings.TrimSpace(query)
	if query != "" {
		filter["$or"] = bson.A{
			bson.M{"name": bson.M{"$regex": query, "$options": "i"}},
			bson.M{"description": bson.M{"$regex": query, "$options": "i"}},
		}
	}

	err := d.app.DB.FindMany(ctx, mapMarkersCollection, filter, &markers, options.Find().SetLimit(1000))
	if err != nil {
		return markers, err
	}

	markers = append(markers, fetchEntityMarkers(ctx, d.app)...)
	return markers, nil
}

func (d *MapsDB) LoadTerritories(ctx context.Context, entity string) ([]Territory, error) {
	territories := make([]Territory, 0)
	if d == nil || d.app == nil || d.app.DB == nil {
		return territories, infraDBUnavailable
	}

	err := d.app.DB.FindMany(ctx, mapTerritoriesCollection, bson.M{"entity": entity}, &territories, options.Find().SetLimit(1000))
	return territories, err
}

func (d *MapsDB) GetPlayerProgress(ctx context.Context, entity string) (map[string]int, error) {
	progress := make(map[string]int)
	if d == nil || d.app == nil || d.app.DB == nil {
		return progress, infraDBUnavailable
	}

	var doc struct {
		Entity            string `bson:"entity" json:"entity"`
		MissionsCompleted int    `bson:"missionsCompleted" json:"missionsCompleted"`
	}

	if entity != "" {
		err := d.app.DB.FindOne(ctx, playerMapProgressCollection, bson.M{"entity": entity}, &doc)
		if err != nil {
			return progress, err
		}
		progress[entity] = doc.MissionsCompleted
		return progress, nil
	}

	docs := make([]struct {
		Entity            string `bson:"entity" json:"entity"`
		MissionsCompleted int    `bson:"missionsCompleted" json:"missionsCompleted"`
	}, 0)
	if err := d.app.DB.FindMany(ctx, playerMapProgressCollection, bson.M{}, &docs, options.Find().SetLimit(1000)); err != nil {
		return progress, err
	}
	for _, item := range docs {
		progress[item.Entity] = item.MissionsCompleted
	}
	return progress, nil
}

func (d *MapsDB) IncrementPlayerProgress(ctx context.Context, entity string) (int, error) {
	if d == nil || d.app == nil || d.app.DB == nil {
		return 0, infraDBUnavailable
	}

	filter := bson.M{"entity": entity}
	if err := d.app.DB.Upsert(ctx, playerMapProgressCollection, filter, bson.M{
		"entity":            entity,
		"missionsCompleted": 0,
	}); err != nil {
		return 0, err
	}
	if err := d.app.DB.Inc(ctx, playerMapProgressCollection, filter, "missionsCompleted", 1); err != nil {
		return 0, err
	}

	progress, err := d.GetPlayerProgress(ctx, entity)
	if err != nil {
		return 0, err
	}
	return progress[entity], nil
}

var infraDBUnavailable = &mapsDBError{"map database unavailable"}

type mapsDBError struct {
	message string
}

func (e *mapsDBError) Error() string {
	return e.message
}

func pxToPct(px int, total int) float64 {
	return (float64(px) / float64(total)) * 100
}

func stringValue(m bson.M, keys ...string) string {
	for _, key := range keys {
		if v, ok := m[key].(string); ok {
			return v
		}
	}
	return ""
}

func floatValue(m bson.M, keys ...string) float64 {
	for _, key := range keys {
		switch v := m[key].(type) {
		case float64:
			return v
		case float32:
			return float64(v)
		case int:
			return float64(v)
		case int32:
			return float64(v)
		case int64:
			return float64(v)
		}
	}
	return 0
}

func nestedCoordinate(m bson.M, keys ...string) (float64, float64) {
	for _, key := range keys {
		if nested, ok := m[key].(bson.M); ok {
			lat := floatValue(nested, "latitude", "lat")
			lng := floatValue(nested, "longitude", "lng")
			if lat != 0 || lng != 0 {
				return lat, lng
			}
		}
	}
	return 0, 0
}

func stablePosition(seed string) (float64, float64) {
	h := fnv.New32a()
	_, _ = h.Write([]byte(seed))
	v := h.Sum32()
	return 12 + float64(v%7600)/100, 12 + float64((v>>8)%7600)/100
}

func getMapCoordinate(m bson.M) (float64, float64) {
	lat := floatValue(m, "latitude", "lat")
	lng := floatValue(m, "longitude", "lng")
	if lat == 0 && lng == 0 {
		lat, lng = nestedCoordinate(m, "coords", "location", "pickup_loc", "dropoff_loc")
	}
	return lat, lng
}

func fetchEntityMarkers(ctx context.Context, app *infra.Deps) []LocationMarker {
	markers := make([]LocationMarker, 0)
	collections := []struct {
		name     string
		category string
		source   string
		idKeys   []string
		nameKeys []string
		url      func(string) string
	}{
		{config.Collections.DeliveriesCollection, "delivery", "Deliveries", []string{"deliveryid", "id", "_id"}, []string{"title", "name", "status"}, func(id string) string { return "/deliveries" }},
		{config.Collections.EventsCollection, "event", "Events", []string{"eventid", "id", "_id"}, []string{"title", "name"}, func(id string) string { return "/events/" + id }},
		{config.Collections.FarmsCollection, "farm", "Farms", []string{"farmid", "id", "_id"}, []string{"name", "title"}, func(id string) string { return "/farms/" + id }},
		{config.Collections.PlacesCollection, "place", "Places", []string{"placeid", "id", "_id"}, []string{"name", "title"}, func(id string) string { return "/places/" + id }},
		{config.Collections.BaitoCollection, "baito", "Baitos", []string{"baitoid", "id", "_id"}, []string{"title", "name"}, func(id string) string { return "/baitos/" + id }},
	}

	if app == nil || app.DB == nil {
		return markers
	}

	for _, spec := range collections {
		if spec.name == "" {
			continue
		}
		docs := make([]bson.M, 0)
		if err := app.DB.FindMany(ctx, spec.name, bson.M{}, &docs, options.Find().SetLimit(500)); err != nil {
			continue
		}
		for _, doc := range docs {
			id := stringValue(doc, spec.idKeys...)
			name := stringValue(doc, spec.nameKeys...)
			if name == "" {
				name = spec.source
			}
			category := spec.category

			lat, lng := getMapCoordinate(doc)
			x, y := stablePosition(spec.category + ":" + id + ":" + name)
			if lat != 0 || lng != 0 {
				x = ((lng + 180) / 360) * 100
				y = (1 - (lat+90)/180) * 100
			}
			if category == "place" {
				placeText := strings.ToLower(strings.Join([]string{name, stringValue(doc, "category", "place", "type")}, " "))
				if strings.Contains(placeText, "petrol") || strings.Contains(placeText, "fuel") || strings.Contains(placeText, "gas station") {
					category = "petrol_pump"
				}
			}

			address := stringValue(doc, "address", "location", "place")
			description := stringValue(doc, "description", "short_desc", "requirements", "status")
			markers = append(markers, LocationMarker{
				ID:          spec.category + "_" + id,
				Name:        name,
				Category:    category,
				X:           math.Min(99, math.Max(1, x)),
				Y:           math.Min(99, math.Max(1, y)),
				Icon:        categoryIcon(category),
				Description: description,
				Details: LocationDetails{
					Address:  address,
					Source:   spec.source,
					SourceID: id,
					URL:      spec.url(id),
				},
			})
		}
	}
	return markers
}

func categoryIcon(category string) string {
	switch category {
	case "delivery":
		return "📦"
	case "event":
		return "🎟️"
	case "farm":
		return "🌾"
	case "place":
		return "📍"
	case "petrol_pump":
		return "⛽"
	case "baito":
		return "💼"
	default:
		return "📍"
	}
}

type MapEntityOption struct {
	Entity string `json:"entity" bson:"entity"`
	Title  string `json:"title" bson:"title"`
}

func (d *MapsDB) LoadMapEntities(ctx context.Context) ([]MapEntityOption, error) {
	entities := make([]MapEntityOption, 0)
	if d == nil || d.app == nil || d.app.DB == nil {
		return entities, infraDBUnavailable
	}

	configs := make([]MapConfig, 0)
	if err := d.app.DB.FindMany(ctx, config.Collections.MapsCollection, bson.M{}, &configs, options.Find().SetLimit(100)); err != nil {
		return entities, err
	}

	for _, cfg := range configs {
		if strings.TrimSpace(cfg.Entity) != "" {
			title := strings.TrimSpace(cfg.Title)
			if title == "" {
				title = cfg.Entity
			}
			entities = append(entities, MapEntityOption{Entity: cfg.Entity, Title: title})
		}
	}
	sort.Slice(entities, func(i, j int) bool {
		return entities[i].Title < entities[j].Title
	})
	return entities, nil
}
