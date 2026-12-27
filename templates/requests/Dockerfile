FROM node:26-alpine AS ui
WORKDIR /ui
COPY ui/package.json ui/package-lock.json ./
RUN npm ci
COPY ui/ ./
RUN npm run build

FROM golang:1.27-alpine AS server
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY VERSION version.go ./
COPY cmd/server ./cmd/server
COPY internal ./internal
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /server ./cmd/server

FROM alpine:3.23
RUN apk upgrade --no-cache && apk add --no-cache git ca-certificates && adduser -D -u 10001 server
COPY --from=server /server /usr/local/bin/server
COPY --from=ui /ui/dist /screens
ENV SCREENS=/screens HOME=/tmp
USER 10001
EXPOSE 8080
ENTRYPOINT ["server"]
