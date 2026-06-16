package models

import "time"

// Reading represents a single noise sample
type Reading struct {
	ID         int64     `json:"id,omitempty"`
	DbLevel    float64   `json:"db"`
	Lat        float64   `json:"lat"`
	Lng        float64   `json:"lng"`
	City       string    `json:"city"`
	RecordedAt time.Time `json:"timestamp"`
}

// BoundingBox represents a geographic area
type BoundingBox struct {
	MinLat float64
	MaxLat float64
	MinLng float64
	MaxLng float64
}

// Contains checks if a reading is inside the bounding box
func (b BoundingBox) Contains(lat, lng float64) bool {
	return lat >= b.MinLat && lat <= b.MaxLat && lng >= b.MinLng && lng <= b.MaxLng
}

// HeatmapFeature represents a GeoJSON feature for an H3 cell
type HeatmapFeature struct {
	Type       string                 `json:"type"`
	Geometry   HeatmapGeometry        `json:"geometry"`
	Properties map[string]interface{} `json:"properties"`
}

type HeatmapGeometry struct {
	Type        string        `json:"type"`
	Coordinates [][][]float64 `json:"coordinates"` // Polygon coordinates
}

type FeatureCollection struct {
	Type     string           `json:"type"`
	Features []HeatmapFeature `json:"features"`
}
