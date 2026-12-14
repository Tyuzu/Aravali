package maps

import (
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"scav/infra"
	"scav/utils"

	"github.com/gorilla/websocket"
)

// --- Domain Structs ---

type MapDimensions struct {
	Width  int `json:"width"`
	Height int `json:"height"`
}

type MapAsset struct {
	Image         string        `json:"image"`
	FallbackImage string        `json:"fallbackImage"`
	Dimensions    MapDimensions `json:"dimensions"`
}

// FEATURE: Multi-Floor / Interior Layer Support
type InteriorFloor struct {
	Level     int              `json:"level"` // e.g., -1 for basement, 1 for ground floor
	Name      string           `json:"name"`  // e.g., "Executive Suite", "Sub-Basement Vault"
	Image     string           `json:"image"` // Map overlay path for this floor
	Locations []LocationMarker `json:"locations,omitempty"`
}

type LocationDetails struct {
	Address   string `json:"address,omitempty"`
	Price     int    `json:"price,omitempty"`
	IntelData string `json:"intelData,omitempty"`
	Source    string `json:"source,omitempty"`
	SourceID  string `json:"sourceId,omitempty"`
	URL       string `json:"url,omitempty"`
}

type LiveEvent struct {
	IsLive           bool      `json:"isLive"`
	EventName        string    `json:"eventName,omitempty"`
	EndsAt           time.Time `json:"endsAt,omitempty"`
	RemainingSecs    int64     `json:"remainingSecs,omitempty"`
	RewardMultiplier float64   `json:"rewardMultiplier,omitempty"`
}

type LocationMarker struct {
	ID          string          `json:"id"`
	Name        string          `json:"name"`
	Category    string          `json:"category"`
	X           float64         `json:"x"`
	Y           float64         `json:"y"`
	FloorLevel  *int            `json:"floorLevel,omitempty"` // Floor identifier for interior markers
	Icon        string          `json:"icon,omitempty"`
	IconURL     string          `json:"iconUrl,omitempty"`
	Description string          `json:"description"`
	MembersOnly bool            `json:"membersOnly"`
	Details     LocationDetails `json:"details,omitempty"`
	LiveEvent   *LiveEvent      `json:"liveEvent,omitempty"`
}

type LockedArea struct {
	ID        string  `json:"id"`
	Label     string  `json:"label"`
	X         float64 `json:"x"`
	Y         float64 `json:"y"`
	Width     float64 `json:"width"`
	Height    float64 `json:"height"`
	Condition string  `json:"condition"`
	DependsOn string  `json:"dependsOn"`
}

type Point2D struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type Territory struct {
	ID            string    `json:"id"`
	GangName      string    `json:"gangName"`
	Color         string    `json:"color"`
	ControlPct    float64   `json:"controlPct"`
	PolygonPoints []Point2D `json:"polygonPoints"`
}

type CategoryFilter struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Icon  string `json:"icon"`
	Count int    `json:"count"`
}

type MapConfig struct {
	Entity      string           `json:"entity"`
	Title       string           `json:"title"`
	Map         MapAsset         `json:"map"`
	Categories  []CategoryFilter `json:"categories,omitempty"`
	LockedAreas []LockedArea     `json:"lockedAreas"`
	Floors      []InteriorFloor  `json:"floors,omitempty"` // Multi-floor configurations
}

type MapResponseData struct {
	Entity         string           `json:"entity"`
	Title          string           `json:"title"`
	Map            MapAsset         `json:"map"`
	Categories     []CategoryFilter `json:"categories"`
	Locations      []LocationMarker `json:"locations"`
	Territories    []Territory      `json:"territories,omitempty"`
	LockedAreas    []LockedArea     `json:"lockedAreas,omitempty"`
	Floors         []InteriorFloor  `json:"floors,omitempty"`
	PlayerProgress map[string]int   `json:"playerProgress"`
	Permalink      *PermalinkInfo   `json:"permalink,omitempty"` // Deep-link context
}

// FEATURE: Deep-Linking & Permalinks Struct
type PermalinkInfo struct {
	URL        string  `json:"url"`
	TargetID   string  `json:"targetId,omitempty"`
	Entity     string  `json:"entity"`
	Zoom       int     `json:"zoom"`
	FocusPoint Point2D `json:"focusPoint"`
	FloorLevel *int    `json:"floorLevel,omitempty"`
}

// FEATURE: Real-Time Player & Vehicle Tracking Structs
type LiveEntity struct {
	ID        string    `json:"id"`
	Type      string    `json:"type"` // "player", "vehicle", "police", "aircraft"
	Name      string    `json:"name"`
	Position  Point2D   `json:"position"`
	Heading   float64   `json:"heading"` // 0–360 degrees
	Speed     float64   `json:"speed"`   // km/h
	Occupants int       `json:"occupants"`
	Floor     int       `json:"floor"`
	Updated   time.Time `json:"updated"`
}

type LiveTrackHub struct {
	clients    map[*websocket.Conn]bool
	broadcast  chan LiveEntity
	register   chan *websocket.Conn
	unregister chan *websocket.Conn
	mu         sync.RWMutex
	entities   map[string]LiveEntity
}

type MeasureResponse struct {
	DistanceMeters  float64 `json:"distanceMeters"`
	DistanceMiles   float64 `json:"distanceMiles"`
	EstimatedTravel string  `json:"estimatedTravel"`
}

type APIResponse struct {
	Success bool        `json:"success"`
	Data    interface{} `json:"data,omitempty"`
	Error   string      `json:"error,omitempty"`
}

// --- WebSocket Upgrader ---

var upgrader = websocket.Upgrader{
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
	CheckOrigin: func(r *http.Request) bool {
		return true // Allow all origins for game overlays; restrict in production
	},
}

// --- Thread-Safe Store ---

type MapStore struct {
	Hub *LiveTrackHub
}

const metersPerPctUnit = 50.0

func NewLiveTrackHub() *LiveTrackHub {
	hub := &LiveTrackHub{
		clients:    make(map[*websocket.Conn]bool),
		broadcast:  make(chan LiveEntity, 100),
		register:   make(chan *websocket.Conn),
		unregister: make(chan *websocket.Conn),
		entities:   make(map[string]LiveEntity),
	}
	go hub.run()
	return hub
}

func (h *LiveTrackHub) run() {
	for {
		select {
		case client := <-h.register:
			h.mu.Lock()
			h.clients[client] = true
			h.mu.Unlock()
		case client := <-h.unregister:
			h.mu.Lock()
			if _, ok := h.clients[client]; ok {
				delete(h.clients, client)
				client.Close()
			}
			h.mu.Unlock()
		case entity := <-h.broadcast:
			h.mu.Lock()
			h.entities[entity.ID] = entity
			payload, _ := json.Marshal(map[string]interface{}{
				"type": "entity_update",
				"data": entity,
			})
			for client := range h.clients {
				err := client.WriteMessage(websocket.TextMessage, payload)
				if err != nil {
					client.Close()
					delete(h.clients, client)
				}
			}
			h.mu.Unlock()
		}
	}
}

func NewMapStore() *MapStore {
	return &MapStore{Hub: NewLiveTrackHub()}
}

var DefaultStore = NewMapStore()

// --- Handlers ---

func GetGtaMap(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		entity := r.URL.Query().Get("entity")
		mapsDB := NewMapsDB(app)
		if entity == "" {
			entities, err := mapsDB.LoadMapEntities(r.Context())
			if err != nil || len(entities) == 0 {
				utils.RespondWithJSON(w, http.StatusNotFound, APIResponse{Success: false, Error: "no map entities configured"})
				return
			}
			entity = entities[0].Entity
		}

		filterCat := r.URL.Query().Get("category")
		searchQuery := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))
		isAuthenticated := r.URL.Query().Get("auth") == "true"

		cfg, err := mapsDB.LoadMapConfig(r.Context(), entity)
		if err != nil {
			utils.RespondWithJSON(w, http.StatusNotFound, APIResponse{Success: false, Error: fmt.Sprintf("entity '%s' not found", entity)})
			return
		}

		progressCopy, err := mapsDB.GetPlayerProgress(r.Context(), entity)
		if err != nil {
			progressCopy = make(map[string]int)
		}

		rawMarkers, err := mapsDB.LoadMarkers(r.Context(), entity, searchQuery)
		if err != nil {
			utils.RespondWithJSON(w, http.StatusInternalServerError, APIResponse{Success: false, Error: "failed to load map markers"})
			return
		}
		territories, err := mapsDB.LoadTerritories(r.Context(), entity)
		if err != nil {
			territories = []Territory{}
		}

		var activeLocks []LockedArea
		for _, area := range cfg.LockedAreas {
			if !isUnlockedForEntity(area, progressCopy, entity) {
				activeLocks = append(activeLocks, area)
			}
		}

		catCounts := make(map[string]int)
		now := time.Now()

		processedMarkers := make([]LocationMarker, 0, len(rawMarkers))
		for _, marker := range rawMarkers {
			m := marker
			catCounts[m.Category]++

			if filterCat != "" && filterCat != "all" && m.Category != filterCat {
				continue
			}

			if m.MembersOnly && !isAuthenticated {
				m.Details.IntelData = ""
			}

			if m.LiveEvent != nil && m.LiveEvent.IsLive {
				rem := m.LiveEvent.EndsAt.Sub(now)
				if rem > 0 {
					m.LiveEvent.RemainingSecs = int64(rem.Seconds())
				} else {
					m.LiveEvent.IsLive = false
					m.LiveEvent.RemainingSecs = 0
				}
			}

			if searchQuery != "" {
				haystack := strings.ToLower(strings.Join([]string{m.Name, m.Description, m.Details.Address, m.Details.Source, m.Category}, " "))
				if !strings.Contains(haystack, searchQuery) {
					continue
				}
			}

			processedMarkers = append(processedMarkers, m)
		}

		categories := []CategoryFilter{
			{ID: "all", Label: "All Icons", Icon: "🌐", Count: len(rawMarkers)},
			{ID: "property", Label: "Properties", Icon: "🏢", Count: catCounts["property"]},
			{ID: "intel", Label: "Intel & Secrets", Icon: "🔒", Count: catCounts["intel"]},
			{ID: "live_event", Label: "Live Events", Icon: "💀", Count: catCounts["live_event"]},
			{ID: "delivery", Label: "Deliveries", Icon: "📦", Count: catCounts["delivery"]},
			{ID: "event", Label: "Events", Icon: "🎟️", Count: catCounts["event"]},
			{ID: "farm", Label: "Farms", Icon: "🌾", Count: catCounts["farm"]},
			{ID: "place", Label: "Places", Icon: "📍", Count: catCounts["place"]},
			{ID: "petrol_pump", Label: "Petrol Pumps", Icon: "⛽", Count: catCounts["petrol_pump"]},
			{ID: "baito", Label: "Baitos", Icon: "💼", Count: catCounts["baito"]},
		}

		// FEATURE: Deep-Linking & Permalinks Resolution
		var permalink *PermalinkInfo
		targetMarkerID := r.URL.Query().Get("marker")
		xStr := r.URL.Query().Get("x")
		yStr := r.URL.Query().Get("y")
		floorStr := r.URL.Query().Get("floor")

		if targetMarkerID != "" || (xStr != "" && yStr != "") {
			zoom, _ := strconv.Atoi(r.URL.Query().Get("zoom"))
			if zoom == 0 {
				zoom = 4 // Default focus zoom level
			}

			focusX, _ := strconv.ParseFloat(xStr, 64)
			focusY, _ := strconv.ParseFloat(yStr, 64)

			if targetMarkerID != "" {
				for _, m := range processedMarkers {
					if m.ID == targetMarkerID {
						focusX = m.X
						focusY = m.Y
						break
					}
				}
			}

			var floorPtr *int
			if floorStr != "" {
				if fVal, err := strconv.Atoi(floorStr); err == nil {
					floorPtr = &fVal
				}
			}

			permalink = &PermalinkInfo{
				URL:        r.URL.String(),
				TargetID:   targetMarkerID,
				Entity:     entity,
				Zoom:       zoom,
				FocusPoint: Point2D{X: focusX, Y: focusY},
				FloorLevel: floorPtr,
			}
		}

		utils.RespondWithJSON(w, http.StatusOK, APIResponse{
			Success: true,
			Data: MapResponseData{
				Entity:         cfg.Entity,
				Title:          cfg.Title,
				Map:            cfg.Map,
				Categories:     categories,
				Locations:      processedMarkers,
				Territories:    territories,
				LockedAreas:    activeLocks,
				Floors:         cfg.Floors,
				PlayerProgress: progressCopy,
				Permalink:      permalink,
			},
		})
	}
}

// FEATURE: Real-Time Player & Vehicle Tracking WebSocket Handler
func HandleLiveTrackingWS(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		http.Error(w, "Could not open websocket connection", http.StatusBadRequest)
		return
	}

	DefaultStore.Hub.register <- conn

	// Send initial state batch
	DefaultStore.Hub.mu.RLock()
	initialEntities := make([]LiveEntity, 0, len(DefaultStore.Hub.entities))
	for _, entity := range DefaultStore.Hub.entities {
		initialEntities = append(initialEntities, entity)
	}
	DefaultStore.Hub.mu.RUnlock()

	_ = conn.WriteJSON(map[string]interface{}{
		"type": "initial_state",
		"data": initialEntities,
	})

	// Reader loop (handles incoming player position broadcasts from game client/bridge)
	go func() {
		defer func() {
			DefaultStore.Hub.unregister <- conn
		}()

		for {
			var entity LiveEntity
			err := conn.ReadJSON(&entity)
			if err != nil {
				break
			}
			entity.Updated = time.Now()
			DefaultStore.Hub.broadcast <- entity
		}
	}()
}

// FEATURE: Measurement Distance Calculation Endpoint
func CalculateDistance(w http.ResponseWriter, r *http.Request) {
	x1Str := r.URL.Query().Get("x1")
	y1Str := r.URL.Query().Get("y1")
	x2Str := r.URL.Query().Get("x2")
	y2Str := r.URL.Query().Get("y2")

	x1, err1 := strconv.ParseFloat(x1Str, 64)
	y1, err2 := strconv.ParseFloat(y1Str, 64)
	x2, err3 := strconv.ParseFloat(x2Str, 64)
	y2, err4 := strconv.ParseFloat(y2Str, 64)

	if err1 != nil || err2 != nil || err3 != nil || err4 != nil {
		utils.RespondWithJSON(w, http.StatusBadRequest, APIResponse{Success: false, Error: "invalid coordinates provided"})
		return
	}

	dx := x2 - x1
	dy := y2 - y1
	pctDistance := math.Sqrt(dx*dx + dy*dy)

	meters := pctDistance * metersPerPctUnit
	miles := meters / 1609.34
	seconds := meters / 25.0

	var timeStr string
	if seconds < 60 {
		timeStr = fmt.Sprintf("%.0fs", seconds)
	} else {
		timeStr = fmt.Sprintf("%.1fm", seconds/60.0)
	}

	utils.RespondWithJSON(w, http.StatusOK, APIResponse{
		Success: true,
		Data: MeasureResponse{
			DistanceMeters:  math.Round(meters*10) / 10,
			DistanceMiles:   math.Round(miles*100) / 100,
			EstimatedTravel: timeStr,
		},
	})
}

func UpdatePlayerProgress(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		entity := r.URL.Query().Get("entity")
		mapsDB := NewMapsDB(app)
		if entity == "" {
			entities, err := mapsDB.LoadMapEntities(r.Context())
			if err != nil || len(entities) == 0 {
				utils.RespondWithJSON(w, http.StatusBadRequest, APIResponse{Success: false, Error: "no map entity configured"})
				return
			}
			entity = entities[0].Entity
		}

		if _, err := mapsDB.LoadMapConfig(r.Context(), entity); err != nil {
			utils.RespondWithJSON(w, http.StatusBadRequest, APIResponse{Success: false, Error: "invalid entity"})
			return
		}

		newVal, err := mapsDB.IncrementPlayerProgress(r.Context(), entity)
		if err != nil {
			utils.RespondWithJSON(w, http.StatusInternalServerError, APIResponse{Success: false, Error: "failed to update map progress"})
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, APIResponse{
			Success: true,
			Data: map[string]interface{}{
				"entity":            entity,
				"missionsCompleted": newVal,
			},
		})
	}
}

func GetPlayerProgress(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		entity := r.URL.Query().Get("entity")
		mapsDB := NewMapsDB(app)
		progress, err := mapsDB.GetPlayerProgress(r.Context(), entity)
		if err != nil {
			utils.RespondWithJSON(w, http.StatusInternalServerError, APIResponse{Success: false, Error: "failed to load map progress"})
			return
		}

		if entity != "" {
			val, ok := progress[entity]
			if !ok {
				utils.RespondWithJSON(w, http.StatusNotFound, APIResponse{Success: false, Error: "progress not found"})
				return
			}
			utils.RespondWithJSON(w, http.StatusOK, APIResponse{
				Success: true,
				Data: map[string]interface{}{
					"entity":            entity,
					"missionsCompleted": val,
				},
			})
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, APIResponse{Success: true, Data: progress})
	}
}

func GetGtaMapEntities(app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		entities, err := NewMapsDB(app).LoadMapEntities(r.Context())
		if err != nil {
			utils.RespondWithJSON(w, http.StatusInternalServerError, APIResponse{Success: false, Error: "failed to load map entities"})
			return
		}

		utils.RespondWithJSON(w, http.StatusOK, APIResponse{Success: true, Data: entities})
	}
}

func isUnlockedForEntity(area LockedArea, progress map[string]int, currentEntity string) bool {
	checkEntity := area.DependsOn
	if checkEntity == "" {
		checkEntity = currentEntity
	}

	val := progress[checkEntity]

	if area.DependsOn != "" && progress[area.DependsOn] == 0 {
		return false
	}

	if strings.HasPrefix(area.Condition, "mission>=") {
		nStr := strings.TrimPrefix(area.Condition, "mission>=")
		if n, err := strconv.Atoi(nStr); err == nil {
			return val >= n
		}
		return false
	}

	return true
}
