package newchat

import (
	"context"
	"encoding/json"
	"html"
	"net/http"
	"net/url"
	"scav/middleware"
	log "scav/utils/logger"
	"strings"
	"time"

	"scav/infra"
	"scav/utils"

	"github.com/gorilla/websocket"
)

// ------------------------- Helpers -------------------------

func closeChanSafe(ch chan []byte) {
	defer func() { _ = recover() }()
	close(ch)
}

func normalizedOrigin(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	parsed, err := url.Parse(raw)
	if err != nil {
		return strings.TrimRight(raw, "/")
	}
	if parsed.Scheme == "" || parsed.Host == "" {
		return strings.TrimRight(raw, "/")
	}
	return parsed.Scheme + "://" + parsed.Host
}

func originAllowed(app *infra.Deps) func(r *http.Request) bool {
	return func(r *http.Request) bool {
		origin := r.Header.Get("Origin")
		if origin == "" {
			return true // Non-browser clients and same-origin tools may omit Origin.
		}

		normalized := normalizedOrigin(origin)
		for _, allowed := range app.Config.AllowedOrigins {
			allowed = strings.TrimSpace(allowed)
			if allowed == "*" || normalizedOrigin(allowed) == normalized {
				return true
			}
		}

		// Allow same-host deployments even when the public origin is not listed separately.
		parsedOrigin, err := url.Parse(origin)
		if err == nil && parsedOrigin.Host != "" {
			if strings.EqualFold(parsedOrigin.Host, r.Host) {
				return true
			}
		}

		log.Printf("WebSocket connection rejected from unauthorized origin: %s", html.EscapeString(origin)) // #nosec G706
		return false
	}
}

// ------------------------- Hub lifecycle -------------------------

func NewHub() *Hub {
	return &Hub{
		rooms:      make(map[string]map[*Client]bool),
		register:   make(chan *Client),
		unregister: make(chan *Client),
		broadcast:  make(chan broadcastMsg),
		stopChan:   make(chan struct{}),
	}
}

func (h *Hub) Run() {
	for {
		select {
		case <-h.stopChan:
			return
		case c := <-h.register:
			h.mu.Lock()
			if h.stopped {
				h.mu.Unlock()
				c.cancel()
				_ = c.Conn.Close() // #nosec G104
				closeChanSafe(c.Send)
				continue
			}
			if h.rooms[c.Room] == nil {
				h.rooms[c.Room] = make(map[*Client]bool)
			}
			h.rooms[c.Room][c] = true
			h.mu.Unlock()
		case c := <-h.unregister:
			h.mu.Lock()
			if clients := h.rooms[c.Room]; clients != nil {
				if _, ok := clients[c]; ok {
					delete(clients, c)
					closeChanSafe(c.Send)
				}
				if len(clients) == 0 {
					delete(h.rooms, c.Room)
				}
			}
			h.mu.Unlock()
		case m := <-h.broadcast:
			h.mu.Lock()
			if clients := h.rooms[m.Room]; clients != nil {
				// Create a copy of clients to iterate over (avoid map modification during iteration)
				sclientsList := make([]*Client, 0, len(clients))
				for client := range clients {
					sclientsList = append(sclientsList, client)
				}
				h.mu.Unlock()

				for _, client := range sclientsList {
					select {
					case client.Send <- m.Data:
					default:
						closeChanSafe(client.Send)
						h.mu.Lock()
						delete(clients, client)
						h.mu.Unlock()
					}
				}
			} else {
				h.mu.Unlock()
			}
		}
	}
}

func (h *Hub) Stop() {
	h.mu.Lock()
	if h.stopped {
		h.mu.Unlock()
		return
	}
	h.stopped = true
	h.stopOnce.Do(func() { close(h.stopChan) })

	roomsCopy := h.rooms
	h.rooms = make(map[string]map[*Client]bool)
	h.mu.Unlock()

	for _, clients := range roomsCopy {
		for c := range clients {
			c.cancel()
			_ = c.Conn.Close() // #nosec G104
			closeChanSafe(c.Send)
		}
	}
	log.Println("hub stopped")
}

// ------------------------- WebSocket -------------------------

func WebSocketHandler(hub *Hub, app *infra.Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		room := strings.TrimSpace(utils.GetParam(r, "room"))
		if room == "" {
			http.Error(w, "room required", http.StatusBadRequest)
			return
		}

		var token string
		if auth := r.Header.Get("Authorization"); auth != "" {
			token = auth
		} else if accessToken := strings.TrimSpace(r.URL.Query().Get("access_token")); accessToken != "" {
			token = "Bearer " + accessToken
		} else if cookie, err := r.Cookie("token"); err == nil && cookie.Value != "" {
			token = "Bearer " + cookie.Value
		} else {
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}

		claims, err := middleware.ValidateJWT(token)
		if err != nil {
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		if _, err := getChatForUser(ctx, app, room, claims.UserID); err != nil {
			http.Error(w, "Forbidden", http.StatusForbidden)
			return
		}

		upgraderWithOrigin := websocket.Upgrader{
			CheckOrigin: originAllowed(app),
		}
		conn, err := upgraderWithOrigin.Upgrade(w, r, nil)
		if err != nil {
			return
		}

		clientCtx, clientCancel := context.WithCancel(context.Background())
		client := &Client{
			Conn:   conn,
			Send:   make(chan []byte, 256),
			Room:   room,
			UserID: claims.UserID,
			ctx:    clientCtx,
			cancel: clientCancel,
		}

		// send history
		go func() {
			history, err := getRoomMessages(clientCtx, app, room)
			if err != nil {
				return
			}

			for i := len(history) - 1; i >= 0; i-- {
				out := outboundPayload{
					Action:    "chat",
					ID:        history[i].MessageID,
					Room:      history[i].Room,
					SenderID:  history[i].SenderID,
					Content:   history[i].Content,
					Files:     history[i].Files,
					Timestamp: history[i].Timestamp,
				}
				if data, err := json.Marshal(out); err == nil {
					select {
					case client.Send <- data:
					case <-client.ctx.Done():
						return
					}
				}
			}
		}()

		hub.register <- client
		go writePump(client, hub)
		go readPump(client, hub, app)
	}
}

func writePump(c *Client, hub *Hub) {
	defer func() {
		hub.unregister <- c
		c.cancel()
		_ = c.Conn.Close() // #nosec G104
	}()

	for {
		select {
		case <-c.ctx.Done():
			return
		case msg, ok := <-c.Send:
			if !ok {
				return
			}
			_ = c.Conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := c.Conn.WriteMessage(websocket.TextMessage, msg); err != nil {
				return
			}
		}
	}
}

func readPump(c *Client, hub *Hub, app *infra.Deps) {
	defer func() {
		hub.unregister <- c
		c.cancel()
		_ = c.Conn.Close() // #nosec G104
	}()

	for {
		select {
		case <-c.ctx.Done():
			return
		default:
			_ = c.Conn.SetReadDeadline(time.Now().Add(60 * time.Second))
			_, raw, err := c.Conn.ReadMessage()
			if err != nil {
				return
			}

			var in inboundPayload
			if err := json.Unmarshal(raw, &in); err != nil {
				continue
			}

			switch in.Action {
			case "chat":
				msg := Message{
					MessageID: utils.GenerateRandomDigitString(16),
					Room:      c.Room,
					SenderID:  c.UserID,
					Content:   in.Content,
					Timestamp: time.Now().Unix(),
				}

				if err := insertMessage(c.ctx, app, msg); err != nil {
					continue
				}

				out := outboundPayload{
					Action:    "chat",
					ID:        msg.MessageID,
					Room:      msg.Room,
					SenderID:  msg.SenderID,
					Content:   msg.Content,
					Timestamp: msg.Timestamp,
				}
				data, _ := json.Marshal(out)
				hub.broadcast <- broadcastMsg{Room: c.Room, Data: data}

			case "edit":
				if err := UpdatexMessage(c.UserID, in.ID, in.Content, app); err != nil {
					continue
				}
				out := outboundPayload{
					Action:    "edit",
					ID:        in.ID,
					Content:   in.Content,
					Timestamp: time.Now().Unix(),
				}
				data, _ := json.Marshal(out)
				hub.broadcast <- broadcastMsg{Room: c.Room, Data: data}

			case "delete":
				if err := DeletexMessage(c.UserID, in.ID, app); err != nil {
					continue
				}
				out := outboundPayload{
					Action: "delete",
					ID:     in.ID,
				}
				data, _ := json.Marshal(out)
				hub.broadcast <- broadcastMsg{Room: c.Room, Data: data}
			}
		}
	}
}
