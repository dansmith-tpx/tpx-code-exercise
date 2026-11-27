# Snip – URL Shortener

A full-stack URL shortener built with **C# / ASP.NET Core 8** (backend) and **React + TypeScript** (frontend), containerised with Docker.

Shorten a URL (with an optional custom alias), browse every shortened URL with paging and sorting by creation date, and delete the ones you no longer need. Visiting a short URL redirects to the full URL.

**Quick start:** `docker compose up --build`, then open http://localhost.

---

## Architecture

### Running in Docker

```mermaid
flowchart TB
    browser["Browser"]

    subgraph compose["docker compose"]
        web["<b>web</b>: nginx (container port 80)<br/>/ → React build (static files)<br/>/shorten, /urls, /{alias}, /health → api:8080"]
        api["<b>api</b>: ASP.NET Core 8 (container port 8080)<br/>UrlsController → UrlShortenerService → EF Core<br/>/health → runs a query against the database"]
        db[("volume url-data<br/>/data/urlshortener.db (SQLite)")]
    end

    browser -- "http://localhost (host port 80)" --> web
    web -- "private Docker network" --> api
    api --> db
```

- Only nginx is published to the host. The API is reachable only from inside the Docker network, so the browser sees a single origin and there are no CORS concerns.
- nginx forwards the browser's `Host` header, so the API builds short URLs with the address the user actually visited (e.g. `http://localhost/abc`).
- `web` waits for `api` to report healthy (`GET /health`) before it starts.
- The backend image runs the test suite during its build, so the image won't build if a test fails.

### Running locally (development)

```mermaid
flowchart LR
    browser["Browser"] -- "localhost:3000" --> vite["Vite dev server (port 3000)<br/>serves the React app with hot reload"]
    vite -- "proxies /shorten, /urls, /{alias}" --> api["API (port 8080)"]
    api --> db[("urlshortener.db")]
```

Vite plays the same role as nginx: it serves the frontend and proxies API paths to the backend, keeping the original `Host` header (`changeOrigin: false`) so short URLs point at `localhost:3000`.

### Project layout

```
frontend/                React + TypeScript (Vite), served by nginx in Docker
backend/
  UrlShortener.Api/      ASP.NET Core 8 Web API + SQLite (EF Core)
  UrlShortener.Tests/    xUnit unit + integration tests
docker-compose.yml       Runs both services together
openapi.yaml             API contract, generated from the code
```

---

## Running with Docker

```bash
docker compose up --build   # (re)build images from the current code and start, then open http://localhost
docker compose down         # stop (data is kept in the volume)
docker compose down -v      # stop and delete the database
```

The website is served on port 80 (http://localhost), replicating what an end user would expect from a deployed site. If port 80 is already in use, change the host side of the `ports` mapping in `docker-compose.yml` (e.g. `"3000:80"`) and open that port instead. See [Production deployment](#production-deployment-behind-a-reverse-proxy) for when a different port is the better choice.

The database starts empty and is kept in the `url-data` volume between restarts.

## Running locally

Prerequisites: .NET 8 SDK and Node.js 20+.

```bash
# Terminal 1 – API on http://localhost:8080 (Swagger UI at /swagger)
cd backend/UrlShortener.Api
dotnet run

# Terminal 2 – frontend on http://localhost:3000
cd frontend
npm ci
npm run dev
```

The API creates `urlshortener.db` on first start if it doesn't exist.

## Running the tests

From the repo root:

```bash
(cd backend && dotnet test)    # service unit tests + HTTP integration tests
(cd frontend && npm test)      # component, hook and API client tests
```

---

## API reference

The full contract is in [`openapi.yaml`](openapi.yaml) (OpenAPI 3.0), generated from the API code by Swashbuckle. When the API is running locally, the live document is at http://localhost:8080/swagger/v1/swagger.yaml, with an interactive Swagger UI at http://localhost:8080/swagger.

**Keeping it up to date** — `openapi.yaml` is a snapshot, so it must be regenerated whenever an endpoint, parameter or response changes. Run the API locally (`dotnet run`) and, from the repo root, save the live document over it:

```bash
curl http://localhost:8080/swagger/v1/swagger.yaml -o openapi.yaml
```

`/health` is an operational endpoint served by ASP.NET's health checks rather than a controller, so it isn't part of the generated contract.

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/shorten` | Create a shortened URL |
| `GET` | `/urls` | List shortened URLs, paged and sorted by creation date |
| `GET` | `/{alias}` | Redirect to the full URL |
| `DELETE` | `/{alias}` | Delete a shortened URL |
| `GET` | `/health` | Health check, including the database |

Errors from the API's own rules use a JSON envelope:

```json
{ "error": "The alias 'my-alias' is already taken." }
```

Short URLs are built from the host of the incoming request, so the examples below show `http://localhost`.

### POST /shorten

```json
// Request
{
  "fullUrl": "https://example.com/very/long/path",
  "customAlias": "my-alias"   // optional
}

// Response 201
{
  "shortUrl": "http://localhost/my-alias",
  "alias": "my-alias",
  "fullUrl": "https://example.com/very/long/path"
}
```

Returns `400` if:
- `fullUrl` is missing or not a valid URL (ASP.NET's standard validation response),
- the alias is malformed (`{ error }`),
- the alias is already taken, or clashes with an API route (`health`, `urls` or `swagger`) (`{ error }`).

If no alias is given, one is generated.

### GET /urls

| Query parameter | Default | Allowed values |
|-----------------|---------|----------------|
| `page` | `1` | 1 or more |
| `pageSize` | `10` | 1–100 |
| `order` | `desc` | `desc` (newest first) or `asc` (oldest first), case-insensitive |

```json
// GET /urls?page=1&pageSize=10&order=desc → 200
{
  "items": [
    {
      "alias": "my-alias",
      "fullUrl": "https://example.com/very/long/path",
      "shortUrl": "http://localhost/my-alias",
      "createdAt": "2026-11-27T11:27:53.1239847Z"
    }
  ],
  "page": 1,
  "pageSize": 10,
  "totalPages": 1,
  "totalCount": 1
}
```

Returns `400` with `{ error }` for an out-of-range `page` or `pageSize`, or an unknown `order`. Non-numeric `page` or `pageSize` values get ASP.NET's standard validation response. A page past the end returns `200` with no items and the correct totals.

### GET /{alias}

Returns `302 Found` redirecting to the full URL, or `404` if the alias doesn't exist.

### DELETE /{alias}

Returns `204 No Content` on success, `404` if the alias doesn't exist.

### GET /health

Returns `200` with `Healthy` if the API can query the database, otherwise `503` with `Unhealthy`.

---

## Design decisions & assumptions

**Persistence** — SQLite via EF Core. Zero-dependency, file-based, and entirely sufficient for this exercise. The database file path is configurable via `DatabasePath` in `appsettings.json` or an environment variable, and is volume-mounted in Docker so data survives container restarts. The schema is created on startup with `EnsureCreated`.

**Alias validation** — Aliases must be 2–64 characters, containing only ASCII letters, numbers, and hyphens. This mirrors typical URL shortener conventions and avoids characters that are awkward in URLs. The frontend applies the same rule before submitting. `health`, `urls` and `swagger` (in any case) are rejected as "already taken", because the API answers those paths itself (`swagger` in development) and the short link would never redirect.

**Random alias generation** — Generated aliases are 7 characters from `[a-zA-Z0-9]`, chosen with `RandomNumberGenerator` (a cryptographically secure generator, so aliases can't be predicted). If a generated alias is already in use, another is tried, up to 5 attempts, before the request fails.

**Paging and sorting** — Paging happens in the database (`Skip`/`Take`) and the response includes the totals the UI needs. Rows are ordered by `CreatedAt` with `Id` as a tie-breaker, so rows created in the same instant keep a stable order and can't repeat or go missing across pages. `order` is parsed by hand rather than bound to an enum, because enum binding also accepts numbers and returns a different error format.

**Dates** — `CreatedAt` is stored in UTC. SQLite doesn't keep the time zone, so EF marks values read back as UTC and the JSON includes a trailing `Z`. The UI shows dates in the viewer's own locale and time zone.

**Health check** — `/health` runs a real query against the `ShortenedUrls` table.

**Error handling** — A global exception middleware catches unhandled exceptions and returns a clean JSON `{ "error": "..." }` envelope. Alias errors (invalid or already taken) are surfaced as typed exceptions from the service layer, translated to 400s in the controller.

**Frontend** — Intentionally lightweight: a custom hook (`useUrlShortener`) owns the URL list and all API interaction; components only keep local UI state, such as the form's inputs. No external state management library is needed at this scale. The list has an explicit loading / error / ready status: a failed first load offers "Try again", and a failed refresh keeps the rows already on screen.

**Testing** — The backend has unit tests (service layer, EF in-memory provider) and integration tests (`WebApplicationFactory` with an in-memory SQLite database, through the full HTTP stack). The frontend has component tests (React Testing Library), hook tests against an in-memory fake API, and API client tests (mocked fetch).

**CORS** — Allowed origins are configured in `appsettings.json`. Both nginx (in Docker) and the Vite dev server (locally) proxy API calls, so the browser only ever talks to one origin. CORS only matters if the frontend is pointed straight at the API with `VITE_API_BASE_URL`.

---

## What changed

### Fixes

- **Delete behaviour** — `DeleteAsync` called `SaveChangesAsync()` *before* removing the entry, and without awaiting it, so deletes were never saved and the row came back on refresh. The entry is now removed, then the change is awaited. The UI also ignores repeat clicks while a delete is in progress, so a slow network can't send duplicate requests, and treats a `404` as "already deleted" and refreshes the list.
- **Generate alias** — Implemented (see [Random alias generation](#design-decisions--assumptions)).
- **UI implementation** — The URL list is now shown with the short URL, full URL, creation date and a delete button, plus an empty state, loading state and error state with retry.
- **`POST /shorten`** — The endpoint was a stub returning `200` with no body. It now returns `201` with the new URL, or `400` with `{ error }` for an invalid or taken alias.

### TODOs

- **Paging** — `GET /urls` takes `page` and `pageSize`, and the UI has previous / next buttons and a page-size selector. Deleting the last row of the last page moves back a page.
- **Sort by creation date** — Newest first by default. The "Created" column header toggles to oldest first.
- **Docker** — `docker-compose.yml` runs the API and frontend together, with a health check, a named volume for the database, and reproducible frontend installs (`npm ci`).
- **README** — This file.

### Other issues found along the way

- Short URLs pointed at the API's port (`localhost:8080`) instead of the site the user was on.
- Each URL's creation date was stored but not returned by the API. It's now returned and marked as UTC, because SQLite doesn't keep the time zone and browsers would otherwise read it as local time.
- `dotnet run` defaulted to port 5000 instead of the 8080 the Vite proxy expects; `launchSettings.json` now sets it.
- Added form validation (required URL, http/https only, alias format) and a `/health` endpoint.

---

## Production deployment (behind a reverse proxy)

The Compose setup publishes nginx on port 80 so it behaves like a deployed site out of the box. In a real deployment it would more likely sit behind an edge reverse proxy (Caddy, nginx, Traefik, or a cloud load balancer) that terminates TLS:

```mermaid
flowchart LR
    internet["Internet"] -- "80 / 443" --> edge["Caddy / nginx<br/>TLS, owns ports 80 and 443"]
    edge -- "127.0.0.1:3000" --> web["web: nginx<br/>(container port 80)"]
    web --> api["api (port 8080)"]
    api --> db[("SQLite volume")]
```

In that case the edge proxy owns ports 80 and 443, and two processes can't both listen on port 80. The app should then be published on an internal port instead, for example:

```yaml
ports:
  - "127.0.0.1:3000:80"   # only reachable from the host itself, i.e. by the edge proxy
```

or not published at all, with the edge proxy joined to the same Docker network. A Caddy config would be as small as:

```
snip.example.com {
    reverse_proxy 127.0.0.1:3000
}
```
