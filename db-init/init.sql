-- Enable extensions
CREATE EXTENSION IF NOT EXISTS postgis;

-- Create readings table
CREATE TABLE readings (
    id SERIAL PRIMARY KEY,
    geom GEOGRAPHY(POINT) NOT NULL,
    db_level FLOAT NOT NULL,
    city VARCHAR(100),
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL
);

-- Spatial index
CREATE INDEX idx_readings_geom ON readings USING GIST(geom);
-- Index for expiration
CREATE INDEX idx_readings_expires_at ON readings(expires_at);
