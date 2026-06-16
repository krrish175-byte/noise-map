package ws

import (
	"encoding/json"
	"log"
	"net/http"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	"github.com/noise-map/backend/internal/models"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return true // Adjust for production
	},
}

type Client struct {
	hub  *Hub
	conn *websocket.Conn
	send chan []byte
	bbox models.BoundingBox
	mu   sync.RWMutex
}

func (c *Client) SetBBox(bbox models.BoundingBox) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.bbox = bbox
}

func (c *Client) GetBBox() models.BoundingBox {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.bbox
}

type Hub struct {
	clients    map[*Client]bool
	broadcast  chan models.Reading
	register   chan *Client
	unregister chan *Client
	mu         sync.RWMutex
}

func NewHub() *Hub {
	return &Hub{
		broadcast:  make(chan models.Reading),
		register:   make(chan *Client),
		unregister: make(chan *Client),
		clients:    make(map[*Client]bool),
	}
}

func (h *Hub) Run() {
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
				close(client.send)
			}
			h.mu.Unlock()
		case reading := <-h.broadcast:
			msg, err := json.Marshal(reading)
			if err != nil {
				continue
			}

			h.mu.RLock()
			for client := range h.clients {
				// Only send if the reading falls inside the client's current bounding box
				if client.GetBBox().Contains(reading.Lat, reading.Lng) {
					select {
					case client.send <- msg:
					default:
						close(client.send)
						delete(h.clients, client)
					}
				}
			}
			h.mu.RUnlock()
		}
	}
}

func (h *Hub) BroadcastReading(r models.Reading) {
	h.broadcast <- r
}

func (h *Hub) ServeWS(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Println("Upgrade error:", err)
		return
	}

	client := &Client{
		hub:  h,
		conn: conn,
		send: make(chan []byte, 256),
	}
	client.hub.register <- client

	go client.writePump()
	go client.readPump()
}

func (c *Client) readPump() {
	defer func() {
		c.hub.unregister <- c
		c.conn.Close()
	}()
	c.conn.SetReadLimit(512)
	c.conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	c.conn.SetPongHandler(func(string) error { c.conn.SetReadDeadline(time.Now().Add(60 * time.Second)); return nil })

	for {
		_, message, err := c.conn.ReadMessage()
		if err != nil {
			break
		}

		// Clients send their current viewport BBox as JSON:
		// {"MinLat": 12.0, "MaxLat": 13.0, "MinLng": 77.0, "MaxLng": 78.0}
		var bbox models.BoundingBox
		if err := json.Unmarshal(message, &bbox); err == nil {
			c.SetBBox(bbox)
		}
	}
}

func (c *Client) writePump() {
	ticker := time.NewTicker(50 * time.Second)
	defer func() {
		ticker.Stop()
		c.conn.Close()
	}()
	for {
		select {
		case message, ok := <-c.send:
			c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if !ok {
				c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			c.conn.WriteMessage(websocket.TextMessage, message)
		case <-ticker.C:
			c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}
