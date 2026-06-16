package db

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// InitPostgres initializes a connection pool to Postgres
func InitPostgres(connString string) (*pgxpool.Pool, error) {
	config, err := pgxpool.ParseConfig(connString)
	if err != nil {
		return nil, fmt.Errorf("error parsing conn string: %w", err)
	}

	config.MaxConns = 20
	config.MinConns = 5
	config.MaxConnIdleTime = 30 * time.Minute

	pool, err := pgxpool.NewWithConfig(context.Background(), config)
	if err != nil {
		return nil, fmt.Errorf("error connecting to postgres: %w", err)
	}

	if err := pool.Ping(context.Background()); err != nil {
		return nil, fmt.Errorf("error pinging postgres: %w", err)
	}

	return pool, nil
}

// RunCleanup periodically deletes expired readings from the database
func RunCleanup(pool *pgxpool.Pool) {
	ticker := time.NewTicker(1 * time.Minute)
	defer ticker.Stop()

	for {
		<-ticker.C
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		res, err := pool.Exec(ctx, "DELETE FROM readings WHERE expires_at < NOW()")
		cancel()
		if err != nil {
			fmt.Printf("Error cleaning up expired readings: %v\n", err)
		} else {
			deleted := res.RowsAffected()
			if deleted > 0 {
				fmt.Printf("Cleaned up %d expired readings\n", deleted)
			}
		}
	}
}
