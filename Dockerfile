# Stage 1: Build the React + Vite PWA
FROM node:22-alpine AS web-builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig*.json vite.config.ts ./
COPY public ./public
COPY src ./src
RUN VITE_BASE_PATH=/ npm run build

# Stage 2: Compile PocketBase + Go extensions with embedded Vite dist/
FROM golang:alpine AS go-builder
WORKDIR /src/server
COPY server/go.mod server/go.sum ./
RUN go mod download
COPY server/ ./
COPY --from=web-builder /app/dist ./web/dist
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/scales-and-squares .

# Stage 3: Minimal production runtime
FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /pb
COPY --from=go-builder /out/scales-and-squares /pb/scales-and-squares
EXPOSE 8090
VOLUME ["/pb/pb_data"]
ENTRYPOINT ["/pb/scales-and-squares", "serve", "--http=0.0.0.0:8090", "--dir=/pb/pb_data"]
