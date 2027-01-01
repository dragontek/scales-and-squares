# Stage 1: Build the React + Vite PWA (always on host BUILDPLATFORM for speed)
FROM --platform=$BUILDPLATFORM node:26-alpine AS web-builder
WORKDIR /app
COPY package.json package-lock.json ./
ENV ONNXRUNTIME_NODE_INSTALL_CUDA=skip
RUN npm ci
COPY index.html tsconfig*.json vite.config.ts ./
COPY public ./public
COPY src ./src
RUN VITE_BASE_PATH=/ npm run build

# Stage 2: Cross-compile PocketBase + Go extensions with embedded Vite dist/
FROM --platform=$BUILDPLATFORM golang:alpine AS go-builder
ARG TARGETOS=linux
ARG TARGETARCH=amd64
WORKDIR /src/server
COPY server/go.mod server/go.sum ./
RUN go mod download
COPY server/ ./
COPY --from=web-builder /app/dist ./web/dist
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH \
    go build -trimpath -ldflags="-s -w" -o /out/scales-and-squares .

# Stage 3: Minimal production runtime (target architecture)
FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /pb
COPY --from=go-builder /out/scales-and-squares /pb/scales-and-squares
EXPOSE 8090
VOLUME ["/pb/pb_data"]
ENTRYPOINT ["/pb/scales-and-squares", "serve", "--http=0.0.0.0:8090", "--dir=/pb/pb_data"]
