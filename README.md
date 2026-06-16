# Noise Map 🌍🔊

![Noise Map Banner](https://images.unsplash.com/photo-1518002171953-a080ee817e1f?ixlib=rb-4.0.3&auto=format&fit=crop&w=1200&q=80)

Noise Map is a real-time, crowdsourced noise pollution mapping platform. It allows users to instantly contribute ambient noise level measurements via a Progressive Web App (PWA) to generate a live, interactive heatmap of global noise pollution.

> **Privacy First**: Noise Map does **not** record audio. It samples the ambient decibel level locally using the Web Audio API for exactly 2 seconds and transmits only a single floating-point number (e.g., `65.4 dB`) alongside GPS coordinates. No voice data ever leaves the device.

---

## 🏗️ Architecture

This project is built with a highly scalable, Google-tier architecture designed for high-throughput, low-latency data ingestion and real-time broadcasting.

### System Design
```mermaid
graph TD
    Client[📱 Client PWA<br>Next.js + MapLibre] -->|POST /readings<br>REST API| API[⚡ Go API Server<br>Chi Router + Rate Limiter]
    Client <-->|ws://live<br>WebSockets| Hub[🔄 Go WebSocket Hub]
    
    API -->|Raw Data| DB[(🐘 PostgreSQL + PostGIS)]
    API -->|Aggregates & Caching| Cache[(🟥 Redis)]
    
    Hub -->|Broadcasts New Pins| Client
    
    subgraph Infrastructure
        API
        Hub
    end
    
    subgraph Data Layer
        DB
        Cache
    end
```

### Tech Stack
*   **Frontend**: Next.js (React), MapLibre GL JS, TailwindCSS, next-pwa.
*   **Backend**: Go (Golang), Chi Router, Gorilla WebSockets.
*   **Database**: PostgreSQL with PostGIS extension for spatial querying.
*   **Caching & Rate Limiting**: Redis.
*   **Geospatial**: Uber's H3 Hexagonal Hierarchical Spatial Index (backend aggregation).
*   **Deployment**: Docker & Docker Compose (Multi-stage builds).

---

## ✨ Key Features

*   **Progressive Web App (PWA)**: Installable on iOS/Android for a native app experience, featuring offline support and caching.
*   **Real-Time WebSocket Broadcasting**: See noise reports drop onto the map globally the second they are submitted.
*   **Distributed Rate Limiting**: Redis-backed sliding window IP rate limiting (10 requests/min) to prevent abuse and spam.
*   **Uber H3 Hexagonal Aggregation**: Backend aggregates raw geospatial points into hex grids for performance at scale.
*   **Graceful UX**: Detailed toast notifications for permission handling, loading states, and API errors.
*   **Reverse Geocoding**: Automatically tags GPS coordinates with city names using the Nominatim API for leaderboard tracking.

---

## 🚀 Getting Started

You can run the entire stack locally with a single command using Docker.

### Prerequisites
*   [Docker](https://docs.docker.com/get-docker/) and Docker Compose
*   (Optional) Make sure ports `3000`, `8080`, `5432`, and `6379` are free.

### Running the Stack

1. **Clone the repository**
   ```bash
   git clone https://github.com/yourusername/noise-map.git
   cd noise-map
   ```

2. **Spin up the infrastructure**
   ```bash
   docker-compose up --build
   ```
   This will build the optimized, multi-stage containers and start PostgreSQL, Redis, the Go Backend, and the Next.js Frontend.

3. **Access the application**
   *   Frontend: `http://localhost:3000`
   *   Backend API: `http://localhost:8080/health`

---

## 📡 API Endpoints

### REST API
*   `GET /health` - Health check.
*   `POST /api/readings` - Submit a new reading. Requires JSON body: `{"latitude": float, "longitude": float, "decibel": float, "city": string}`. (Rate-limited to 10/min per IP).
*   `GET /api/heatmap?lat=x&lng=y&radius=z` - Fetch H3 hex bins for the map.
*   `GET /api/stats` - Global stats (total readings, avg decibels).
*   `GET /api/cities` - Top 10 cities by number of contributions.
*   `GET /api/explore` - Hourly noise averages over the last 24 hours.

### WebSockets
*   `GET /ws/live` - Connect to receive real-time broadcasts of new readings.

---

## 📝 License
MIT License.
