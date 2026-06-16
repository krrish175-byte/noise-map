package api

import (
	"context"
	"net/http"
	"strings"
	"time"

	"github.com/redis/go-redis/v9"
)

// IPRateLimiter creates a middleware that limits requests per IP using Redis.
func IPRateLimiter(rdb *redis.Client, limit int, window time.Duration) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			// Extract IP
			ip := r.Header.Get("X-Forwarded-For")
			if ip == "" {
				ip = r.RemoteAddr
			}
			ip = strings.Split(ip, ":")[0] // Strip port if present

			key := "rate_limit:" + ip

			// Increment the counter
			ctx := context.Background()
			count, err := rdb.Incr(ctx, key).Result()
			if err != nil {
				// If Redis fails, fail open to not block valid traffic, but log it
				next.ServeHTTP(w, r)
				return
			}

			// Set expiration on the first request in the window
			if count == 1 {
				rdb.Expire(ctx, key, window)
			}

			if count > int64(limit) {
				http.Error(w, "Too Many Requests", http.StatusTooManyRequests)
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}
