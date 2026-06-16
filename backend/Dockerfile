# Build Stage
FROM golang:1.25-alpine AS builder

# Add gcc and musl-dev for cgo since uber/h3-go requires CGO
RUN apk add --no-cache git gcc musl-dev

WORKDIR /app

# Copy go mod and sum files
COPY go.mod go.sum ./
RUN go mod download

# Copy the source code
COPY . .

# Build the application with CGO_ENABLED=1
RUN CGO_ENABLED=1 GOOS=linux go build -o /api-server ./cmd/api

# Final Stage (Scratch/Alpine for minimal size)
FROM alpine:latest

WORKDIR /

# Install ca-certificates in case we need to make HTTPS calls
RUN apk --no-cache add ca-certificates

# Copy the binary from the builder stage
COPY --from=builder /api-server /api-server

# Expose port
EXPOSE 8080

# Command to run the executable
CMD ["/api-server"]
