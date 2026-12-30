<p align="center">
  <h1 align="center">CrowdSense AI</h1>
  <p align="center"><strong>Predictive Crowd Intelligence for Live Stadium Operations</strong></p>
</p>

<p align="center">
  <a href="https://crowdsense-ai-e3jr.onrender.com/" target="_blank"><strong>Live Demo (Attendee Map)</strong></a> •
  <a href="https://crowdsense-ai-e3jr.onrender.com/admin" target="_blank"><strong>Operations Dashboard</strong></a>
</p>

<p align="center">
  <a href="./tests"><img src="https://img.shields.io/badge/tests-70%20passing-brightgreen" alt="Tests"></a>
  <a href="https://vitejs.dev"><img src="https://img.shields.io/badge/Vite-6-646CFF?logo=vite" alt="Vite 6"></a>
  <a href="https://vitest.dev"><img src="https://img.shields.io/badge/Vitest-4-6E9F18?logo=vitest" alt="Vitest 4"></a>
  <a href="https://firebase.google.com"><img src="https://img.shields.io/badge/Firebase-12-FFCA28?logo=firebase" alt="Firebase"></a>
</p>

---

## What This Is

CrowdSense AI is a stadium crowd-monitoring and route-optimization web app built with **Vite 6**, **Chart.js**, **Express 5**, and optional **Firebase / Google Cloud Vertex AI** integrations.

It visualizes live zone-level density, runs a **Weighted Rate of Change (WRC)** trend & multi-step forecasting engine with uncertainty bounds, computes strictly non-negative shortest-path routes via Dijkstra's algorithm, and enforces evacuation-safe behavior during **Emergency Mode**.

---

## Architecture

```mermaid
flowchart LR
    Sim["Crowd Simulator (3s Ticks + Per-Zone History)"] -->|Zone Density Events| AI["CongestionPredictor (Local WRC + 3-Step Forecast)"]
    AI -->|Dynamic Non-Negative Penalties| Router["Dijkstra Router + findNearestExit()"]
    UI["Attendee Map & Ops Dashboard"] -->|Optional POST /api/predict| Server["Express 5 Proxy (server.js)"]
    Server -->|Only when configured| Vertex["Google Cloud Vertex AI Endpoint"]
    Server -->|503 / Unconfigured Fallback| AI
    UI -->|Opt-in Throttled Writes| Firebase["Firebase (Auth · Firestore · Analytics · Perf)"]
```

### Project Structure

```
src/
├── ai/               CongestionPredictor — WRC trend detection, 3-step damped forecast, honest fallback
├── algorithms/       Dijkstra shortest path with adjacency list & non-negative weight validation
├── components/       Heatmap (ARIA + keyboard nav), Routing, Flow particles, WaitTimes, Chatbot
├── services/         Firebase client (env-configured, throttled) & Vertex AI proxy client
├── simulation/       Lifecycle-managed crowd simulator with bounded per-zone history
└── utils/            TTL route cache & HTML sanitization / selection validation
server.js             Express 5 server: Helmet CSP, strict CORS, scoped rate limits, /healthz, /api/predict
```

---

## Honest Capability Matrix

To stay transparent for reviewers and operators, features are grouped into what is **genuinely implemented**, what runs in **local/simulated mode by default**, and what requires **external cloud setup**:

### Implemented & Verified
- **Non-negative emergency Dijkstra routing** (`src/algorithms/dijkstra.js`, `src/components/Routing.js`): rejects negative or non-finite edge weights (`RangeError`), prioritizes exit gates (`gate_a`, `gate_b`) via non-exit zone surcharges instead of negative weights, keeps leaving blocked zones possible for evacuees inside them, and provides `findNearestExit()`.
- **Multi-step crowd forecasting** (`src/ai/predictor.js`): damped WRC projection (`CongestionPredictor.forecast()`) clamped to `[0, 1]` with MAD-based uncertainty bounds (`lowerBound`, `upperBound`) and consistent return schema across all edge cases.
- **Per-zone trend tracking** (`src/simulation/simulator.js`): bounded rolling density histories per zone (`zoneHistories`, max 10 samples), clean `startSimulation()` / `stopSimulation()` / `reset()` / `off()`, and error-isolated `emit()`.
- **Emergency-aware Assistant** (`src/components/Chatbot.js`): during active evacuation, blocks amenity/food suggestions and guides attendees solely to the clearest open exit while warning about blocked zones. Supports Escape-to-close and `aria-expanded`.
- **Operations Dashboard** (`admin.html`, `src/admin.js`): KPIs, zone breakdown table, alert log, and 2-dataset Chart.js view (observed history + dashed 3-step WRC forecast with uncertainty band) synced directly to live simulator state — zero hardcoded fake alerts.
- **Security & Server Hardening** (`server.js`, `src/main.js`, `firestore.rules`): XSS-safe toast rendering (`textContent`), `Security.sanitize()` utility, strict CORS (never wildcard + credentials), API-scoped rate limiting, dynamic-region CSP, tightened Firestore rules, and opt-in throttled writes (`30s` crowd log interval, `60s` per-zone alert cooldown).
- **Server-side Vertex AI Proxy** (`POST /api/predict`): returns `503` when unconfigured and calls the real endpoint only when `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_REGION`, and `VERTEX_ENDPOINT_ID` are set. Client `vertexService.js` never fabricates Vertex responses and reports `source: 'local_wrc'` whenever fallback handles a request.
- **Accessibility & CI**: keyboard-navigable SVG heatmap zones (`tabindex="0"`, Enter/Space, live `aria-label`), skip-to-content link, `:focus-visible` outlines, Vite `manualChunks` bundle splitting, and GitHub Actions CI (`.github/workflows/ci.yml`).

### Simulated / Local by Default
- **Crowd & wait-time telemetry**: generated by `DataSimulator` (no live stadium sensors or cameras attached).
- **AI predictions**: runs on the local mathematical WRC engine (`source: 'local_wrc'`) by default until a real Vertex AI endpoint is configured and `VITE_ENABLE_VERTEX=true` is set.
- **Firebase client writes**: disabled by default (`VITE_ENABLE_FIREBASE_WRITES=false`) so open demo tabs do not flood Firestore.
- **Static Render deployment**: `render.yaml` deploys the static frontend (`dist/`); `server.js` runs when deployed via Docker / Cloud Run.

### Future Integrations (Not Yet Built)
- Computer-vision crowd density ingestion from venue cameras.
- Deployed Vertex AI custom model endpoint (e.g., LSTM / Temporal Fusion model).
- Firebase App Check + operator custom auth claims restricting `read` access in production Firestore rules.
- Multi-venue tenant management and persistent staff alerting webhooks/SMS.

---

## Testing

**70 passing tests** across **9 test files** using Vitest 4:

```
 ✓ test/basic.test.js         1 test  — smoke check
 ✓ tests/ai.test.js          13 tests — WRC trend, multi-step forecast, bounds, Vertex fallback honesty
 ✓ tests/algorithms.test.js  11 tests — Dijkstra optimality, negative/non-finite weight rejection
 ✓ tests/chatbot.test.js      5 tests — normal queries, emergency override, blocked-zone exclusion
 ✓ tests/integration.test.js 13 tests — emergency routing, non-negative weights, findNearestExit
 ✓ tests/robustness.test.js   8 tests — route cache TTL & edge-case guards
 ✓ tests/routing.test.js      4 tests — reactive & proactive density penalties
 ✓ tests/security.test.js    11 tests — XSS sanitization, CORS rules, Vertex config, write throttling
 ✓ tests/simulator.test.js    4 tests — lifecycle, listener error isolation, off(), bounded histories
```

---

## Setup & Deployment

```bash
npm ci
npm run dev        # Local dev server: http://localhost:5173
npm test           # Run all 70 tests
npm run build      # Build production bundle to dist/
```

- **Local Ops Dashboard:** `http://localhost:5173/admin.html`
- **Production Attendee Map (Render):** [crowdsense-ai-e3jr.onrender.com](https://crowdsense-ai-e3jr.onrender.com/)
- **Production Ops Dashboard (Render):** [crowdsense-ai-e3jr.onrender.com/admin](https://crowdsense-ai-e3jr.onrender.com/admin)

### Environment Variables

Copy `.env.example` to `.env` for local or containerized runs. Never commit real secrets or tokens.

| Variable | Scope | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | Server | `8080` | HTTP port for `server.js` |
| `CORS_ORIGIN` | Server | *(empty — same-origin)* | Comma-separated origin allowlist |
| `GOOGLE_CLOUD_PROJECT` | Server | `crowdsense-ai-7d584` | GCP project for Vertex AI proxy |
| `GOOGLE_CLOUD_REGION` | Server | `asia-south1` | GCP region for Vertex AI & CSP |
| `VERTEX_ENDPOINT_ID` | Server | *(empty)* | Deployed Vertex AI endpoint ID (enables `/api/predict`) |
| `VERTEX_ACCESS_TOKEN` | Server | *(empty)* | Optional local bearer token (Cloud Run uses metadata server) |
| `VITE_FIREBASE_*` | Client | *(empty except project IDs)* | Firebase web app config |
| `VITE_ENABLE_FIREBASE_WRITES` | Client | `false` | Opt-in switch for throttled Firestore writes |
| `VITE_ENABLE_VERTEX` | Client | `false` | Opt-in switch to call `/api/predict` |
| `VITE_VERTEX_PROXY_URL` | Client | `/api/predict` | Optional override for server prediction proxy URL |

### Containerized Deployment (Docker / Cloud Run)

```bash
docker build -t crowdsense-ai .
docker run -p 8080:8080 --env-file .env crowdsense-ai
```

Health check endpoint: `GET /healthz` (reports `status`, `uptime`, `vertexConfigured`, and heap usage).

---

## Author & License

- **Author:** [Shivansh Mishra](https://github.com/sirshivansh)
- **License:** [MIT](./LICENSE)
