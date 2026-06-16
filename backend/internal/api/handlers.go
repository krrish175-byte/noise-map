package api

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"sort"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/noise-map/backend/internal/models"
	"github.com/noise-map/backend/internal/ws"
	"github.com/redis/go-redis/v9"
	"github.com/uber/h3-go/v4"
)

type Handlers struct {
	pool *pgxpool.Pool
	rdb  *redis.Client
	hub  *ws.Hub
}

func NewHandlers(pool *pgxpool.Pool, rdb *redis.Client, hub *ws.Hub) *Handlers {
	return &Handlers{pool: pool, rdb: rdb, hub: hub}
}

func (h *Handlers) WsLive(w http.ResponseWriter, r *http.Request) {
	h.hub.ServeWS(w, r)
}

func (h *Handlers) PostReading(w http.ResponseWriter, r *http.Request) {
	var reading models.Reading
	if err := json.NewDecoder(r.Body).Decode(&reading); err != nil {
		http.Error(w, "Invalid request payload", http.StatusBadRequest)
		return
	}

	// Validate limits
	if reading.DbLevel < 20 || reading.DbLevel > 140 {
		http.Error(w, "Invalid dB level", http.StatusBadRequest)
		return
	}
	if reading.Lat < -90 || reading.Lat > 90 || reading.Lng < -180 || reading.Lng > 180 {
		http.Error(w, "Invalid coordinates", http.StatusBadRequest)
		return
	}

	if reading.RecordedAt.IsZero() {
		reading.RecordedAt = time.Now()
	}

	if reading.City == "" {
		reading.City = "Unknown"
	}

	expiresAt := reading.RecordedAt.Add(30 * time.Minute)

	// Save to Postgres
	query := `INSERT INTO readings (geom, db_level, city, recorded_at, expires_at) 
			  VALUES (ST_SetSRID(ST_MakePoint($1, $2), 4326), $3, $4, $5, $6) RETURNING id`
	err := h.pool.QueryRow(context.Background(), query, reading.Lng, reading.Lat, reading.DbLevel, reading.City, reading.RecordedAt, expiresAt).Scan(&reading.ID)
	if err != nil {
		http.Error(w, "Failed to store reading", http.StatusInternalServerError)
		return
	}

	// Save to Redis for fast heatmap calculation. We use resolution 9 (~174m edge length) for fine granularity
	cell, err := h3.LatLngToCell(h3.NewLatLng(reading.Lat, reading.Lng), 9)
	if err != nil {
		http.Error(w, "Invalid coordinates for H3", http.StatusBadRequest)
		return
	}
	redisKey := fmt.Sprintf("cell:%s", h3.CellToString(cell))

	// ZADD key score member
	// score is timestamp, member is db_level.
	// Since multiple readings might have exactly the same db_level, we append the ID to make it unique
	member := fmt.Sprintf("%f:%d", reading.DbLevel, reading.ID)
	h.rdb.ZAdd(context.Background(), redisKey, redis.Z{
		Score:  float64(reading.RecordedAt.Unix()),
		Member: member,
	})

	// Also add the cell to a set of active cells so we know what to query
	h.rdb.SAdd(context.Background(), "active_cells", h3.CellToString(cell))

	// Broadcast via WebSocket
	h.hub.BroadcastReading(reading)

	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(reading)
}

func (h *Handlers) GetHeatmap(w http.ResponseWriter, r *http.Request) {
	minLat, _ := strconv.ParseFloat(r.URL.Query().Get("minLat"), 64)
	maxLat, _ := strconv.ParseFloat(r.URL.Query().Get("maxLat"), 64)
	minLng, _ := strconv.ParseFloat(r.URL.Query().Get("minLng"), 64)
	maxLng, _ := strconv.ParseFloat(r.URL.Query().Get("maxLng"), 64)

	// Get active cells
	cells, err := h.rdb.SMembers(context.Background(), "active_cells").Result()
	if err != nil {
		http.Error(w, "Failed to get active cells", http.StatusInternalServerError)
		return
	}

	cutoff := time.Now().Add(-30 * time.Minute).Unix()

	// Define our own local feature struct temporarily
	type Feature struct {
		Type       string                 `json:"type"`
		Geometry   map[string]interface{} `json:"geometry"`
		Properties map[string]interface{} `json:"properties"`
	}
	
	features := []Feature{}

	for _, cellStr := range cells {
		cell := h3.CellFromString(cellStr)
		latLng, err := h3.CellToLatLng(cell)
		if err != nil {
			continue
		}

		// Simple bounding box check
		if latLng.Lat < minLat || latLng.Lat > maxLat || latLng.Lng < minLng || latLng.Lng > maxLng {
			continue
		}

		redisKey := fmt.Sprintf("cell:%s", cellStr)
		// Get readings in last 30 min
		opt := redis.ZRangeBy{
			Min: fmt.Sprintf("%d", cutoff),
			Max: "+inf",
		}
		readings, err := h.rdb.ZRangeByScoreWithScores(context.Background(), redisKey, &opt).Result()
		if err != nil || len(readings) == 0 {
			// Clean up empty cells
			if len(readings) == 0 {
				h.rdb.SRem(context.Background(), "active_cells", cellStr)
			}
			continue
		}

		// Calculate weighted median
		// weight = 1 / (age_minutes + 1)
		type valWeight struct {
			val    float64
			weight float64
		}
		var list []valWeight
		totalWeight := 0.0

		for _, item := range readings {
			var dbLevel float64
			var id int64
			fmt.Sscanf(item.Member.(string), "%f:%d", &dbLevel, &id)

			ageMinutes := time.Now().Sub(time.Unix(int64(item.Score), 0)).Minutes()
			if ageMinutes < 0 {
				ageMinutes = 0
			}
			weight := 1.0 / (ageMinutes + 1.0)
			
			list = append(list, valWeight{val: dbLevel, weight: weight})
			totalWeight += weight
		}

		// Sort by value
		sort.Slice(list, func(i, j int) bool {
			return list[i].val < list[j].val
		})

		// Find weighted median
		var median float64
		currentWeight := 0.0
		halfWeight := totalWeight / 2.0
		for _, item := range list {
			currentWeight += item.weight
			if currentWeight >= halfWeight {
				median = item.val
				break
			}
		}

		count := len(readings)
		confidence := "low"
		if count >= 3 && count <= 10 {
			confidence = "medium"
		} else if count > 10 {
			confidence = "high"
		}

		// Get Hexagon boundary
		boundary, err := h3.CellToBoundary(cell)
		if err != nil {
			continue
		}

		coords := make([][]float64, 0, len(boundary)+1)
		for _, vertex := range boundary {
			coords = append(coords, []float64{vertex.Lng, vertex.Lat})
		}
		// Close the polygon
		if len(boundary) > 0 {
			coords = append(coords, []float64{boundary[0].Lng, boundary[0].Lat})
		}

		geom := map[string]interface{}{
			"type": "Polygon",
			"coordinates": [][][]float64{coords},
		}

		features = append(features, Feature{
			Type: "Feature",
			Geometry: geom,
			Properties: map[string]interface{}{
				"db_median": math.Round(median*10)/10,
				"reading_count": count,
				"confidence": confidence,
				"h3_index": cellStr,
			},
		})
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"type": "FeatureCollection",
		"features": features,
	})
}

func (h *Handlers) GetStats(w http.ResponseWriter, r *http.Request) {
	// For simplicity, we just return overall stats from the DB
	var median float64
	var loudest float64
	var quietest float64
	var count int

	// Basic query since this is an MVP
	query := `SELECT 
		COUNT(*),
		COALESCE(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY db_level), 0),
		COALESCE(MAX(db_level), 0),
		COALESCE(MIN(db_level), 0)
	FROM readings WHERE expires_at > NOW()`
	
	err := h.pool.QueryRow(context.Background(), query).Scan(&count, &median, &loudest, &quietest)
	if err != nil {
		http.Error(w, "Failed to get stats", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"reading_count": count,
		"median_db": math.Round(median*10)/10,
		"loudest_db": math.Round(loudest*10)/10,
		"quietest_db": math.Round(quietest*10)/10,
	})
}

func (h *Handlers) GetCities(w http.ResponseWriter, r *http.Request) {
	// Group readings by city
	query := `SELECT 
		city,
		COALESCE(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY db_level), 0) as median_db,
		COUNT(*) as count
	FROM readings 
	WHERE city != 'Unknown' AND expires_at > NOW()
	GROUP BY city
	ORDER BY median_db DESC
	LIMIT 50`

	rows, err := h.pool.Query(context.Background(), query)
	if err != nil {
		http.Error(w, "Failed to fetch cities", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	type CityStat struct {
		Name  string  `json:"name"`
		Db    float64 `json:"db"`
		Count int     `json:"count"`
	}

	var cities []CityStat
	for rows.Next() {
		var c CityStat
		if err := rows.Scan(&c.Name, &c.Db, &c.Count); err == nil {
			c.Db = math.Round(c.Db*10) / 10
			cities = append(cities, c)
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(cities)
}

func (h *Handlers) GetExplore(w http.ResponseWriter, r *http.Request) {
	// Aggregate hourly median DB for all readings in the past 24 hours
	query := `SELECT 
		EXTRACT(HOUR FROM recorded_at) as hr,
		COALESCE(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY db_level), 0) as median_db,
		COUNT(*) as count
	FROM readings
	WHERE recorded_at > NOW() - INTERVAL '24 hours'
	GROUP BY hr
	ORDER BY hr ASC`

	rows, err := h.pool.Query(context.Background(), query)
	if err != nil {
		http.Error(w, "Failed to fetch explore data", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	type HourlyStat struct {
		Hour  int     `json:"hour"`
		Db    float64 `json:"db"`
		Count int     `json:"count"`
	}

	var hourly []HourlyStat
	for rows.Next() {
		var s HourlyStat
		if err := rows.Scan(&s.Hour, &s.Db, &s.Count); err == nil {
			s.Db = math.Round(s.Db*10) / 10
			hourly = append(hourly, s)
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(hourly)
}
