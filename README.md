# scav

Scav is a scalable monolith project with a Go backend and a Vite-based frontend. The repository is organized as a single workspace with separate app boundaries for the API, UI, and operational utilities.

## Structure

- `backend/` — Go API server and domain modules
- `front/` — Vite + TypeScript frontend app
- `utilities/` — helper scripts for maintenance, code quality, and build automation
- `go.work` — Go workspace definition for the backend module

## Quick start

### Frontend

```bash
cd front
npm install
npm run dev
```

### Backend

```bash
cd backend
go mod download
go run .
```

## Useful scripts

### Frontend

```bash
cd front
npm run dev           # start local Vite dev server
npm run dev:host      # start Vite on localhost with host access
npm run build         # build production assets
npm run preview       # preview production build
npm run lint          # auto-fix lint issues
npm run lint:check    # lint without auto-fix
npm run format        # format source files
npm run check:css     # validate CSS assets
npm run check:project # verify frontend project structure
npm run check:backend # ping the backend readiness endpoint
npm run verify        # run project + backend health checks
```

### Backend

```bash
cd backend
go test ./...
go run .
```

## Local setup

### Prerequisites

- Go 1.26.5 or compatible
- Node.js 20+
- Docker with Compose

### Start infrastructure

```bash
docker compose up -d
```

This starts MongoDB on `27017`, Redis on `6379`, PostgreSQL on `5432`, and NATS on `4222`.

### Configure the backend

```bash
cd backend
copy .env.example .env
```

Set all JWT, refresh-token, ticket-HMAC, Stripe, and payment webhook secrets before starting a production-like environment.

### Configure the frontend

The frontend uses `.env.development`, `.env.staging`, and `.env.production`. Set `VITE_MAIN_URL` and `VITE_BANNERDROP_URL` for the target API origin.

### Frontend

```bash
cd front
npm ci
npm run dev
```

### Backend

```bash
cd backend
go mod download
go run ./cmd/api
```

A complete verification run is:

```bash
cd backend
gofmt -w .
go vet ./...
go test ./...

cd ../front
npm run format:check
npm run lint:check
npm run typecheck
npm run test:unit
npm run build
```

## Architecture boundary

This project is organized as a monolith with clearly separated layers:

- `backend/` — HTTP server, routers, application core, infrastructure, and domain logic
- `front/` — Vite frontend for the user interface and client-side state
- `utilities/` — maintenance and project-level automation scripts
- `go.work` — workspace configuration for the Go backend module

The main boundary is simple: the frontend talks to the backend over HTTP/WebSocket endpoints, while the backend owns all persistence, auth, workers, and business logic.

## Health and verification

Use the project checks before opening a PR or testing a fresh environment:

```bash
cd front
npm run check:project
npm run check:backend
```

The backend health check targets the readiness endpoint exposed by the API and will fail fast if the service is down or unreachable.

## Notes

- The project identity is intentionally standardized around the repository name: `scav`.
- The Go module path and frontend package metadata should stay aligned with the repository name to avoid confusion during onboarding and deployment.
