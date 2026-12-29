# Better Minecraft Control Panel

Self-hosted web panel for the existing `bettermc` Docker server. The Minecraft Compose project stays separate. This app never talks to cloud auth, cloud databases, or a public Minecraft status API.

## Architecture

```text
Browser
  → HTTPS / Nginx
  → Next.js (public UI + /api reverse proxy)
  → FastAPI (auth, RBAC, SQLite, monitor, Docker, RCON)
  → bettermc (separate Compose project)
```

Next.js is presentation only. It never opens SQLite, Docker, or RCON. FastAPI is the security boundary and the source of truth.

### Directory layout

```text
compose.yml
.env.example
web/                 Next.js App Router
backend/             FastAPI
deploy/              Nginx example
```

### Trust boundaries

- Public internet can reach Nginx, then Next.js, only.
- FastAPI binds inside Docker network `panel` and publishes no host port.
- SQLite lives in the `panel-data` volume, mounted only into FastAPI.
- RCON stays on the private `block-ops-minecraft` network.
- Docker Engine is reached through `docker-proxy`, not from the browser.

## Authentication and CSRF

Logins are username/password against local users. There is no public registration. Create the first admin with the backend CLI.

Passwords are hashed with Argon2id. Sessions are random 32-byte tokens. Only the SHA-256 hash is stored in SQLite, so a database copy is not a pile of valid cookies.

Cookies:

- `HttpOnly`
- `SameSite=Lax`
- `Secure` when `SESSION_SECURE=true` (production HTTPS)
- 7-day expiry, deleted on logout

**CSRF:** mutations are POST-only. `SameSite=Lax` already blocks cross-site POST cookies. FastAPI also requires either a matching `Origin` from `ALLOWED_ORIGINS` or the custom header `X-Requested-With: MinecraftPanel`. Cross-site form posts cannot set that header. Session IDs are never stored in `localStorage`.

## Authorization

Roles map to capabilities in one place (`backend/app/rbac.py`):

| Role | VIEW_SERVER / LOGS / PLAYERS | CONTROL_SERVER | SEND_COMMAND | MANAGE_USERS / VIEW_AUDIT |
| --- | --- | --- | --- | --- |
| VIEWER | yes | no | no | no |
| MODERATOR | yes | yes | no | no |
| ADMIN | yes | yes | yes | yes |

The UI hides buttons for UX only. Every FastAPI route checks the session and capability again.

## Docker socket

`/var/run/docker.sock` is equivalent to root on the host. This project does **not** mount it into FastAPI.

V1 uses `tecnativa/docker-socket-proxy` with a tight allowlist:

- containers inspect/start/stop/restart/logs
- no `exec`
- no image build
- no network/volume/swarm APIs
- the proxy port is not published

FastAPI only ever looks up `MINECRAFT_CONTAINER` (default `bettermc`). The API never accepts a container name from the browser.

Remaining honest risk: a fully compromised backend can still call the proxy’s allowed container APIs. For a single-server home box that is the accepted tradeoff versus writing a custom Docker wrapper.

## Cross-Compose networking

Create/use the external-looking network `block-ops-minecraft` (this Compose file creates it). Put `bettermc` on that network so the backend can reach:

- Minecraft status: `bettermc:25565`
- RCON: `bettermc:25575`

Do not publish RCON on the host.

One-time attach if BetterMC is already running:

```bash
docker network connect block-ops-minecraft bettermc
```

Or add this to the BetterMC Compose file:

```yaml
networks:
  default:
    # keep the existing BetterMC network
  panel:
    name: block-ops-minecraft
    external: true

services:
  # the service that currently creates container `bettermc`
  mc:
    networks:
      - default
      - panel
```

Minecraft port `25565` can stay published for players. RCON should listen inside Docker only.

## REST API

All browser calls go to same-origin `/api`, which Next.js rewrites to FastAPI.

```text
POST /api/auth/login
POST /api/auth/logout
GET  /api/auth/me

GET  /api/health

GET  /api/server/status
POST /api/server/start
POST /api/server/stop
POST /api/server/restart
GET  /api/server/logs
POST /api/server/command

GET  /api/players
GET  /api/players/{id}

GET  /api/audit
```

`GET /api/server/status` returns the in-memory snapshot from the 5-second monitor. Browsers do not ping Minecraft themselves.

## Two machines

This repo is developed on a separate PC from the Ubuntu home server that runs `bettermc`.

| Machine | Role |
| --- | --- |
| This Windows PC | Edit code, run Next.js + FastAPI for UI/auth work |
| Ubuntu home server | Only place the Compose stack should run. It has `bettermc`, `docker.sock`, and the private Minecraft network |

Do not run `docker compose up` on the dev PC expecting it to control BetterMC. The panel talks to Docker and RCON on *localhost Docker*, so it has to live next to `bettermc`.

## Local UI development (this PC)

```bash
cp .env.example .env
cp web/.env.local.example web/.env.local
```

Backend:

```bash
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Frontend:

```bash
cd web
npm install
npm run dev
```

Create an admin against the local SQLite file:

```bash
cd backend
python -m app.cli create-admin --username nick
```

The dashboard will load. Server state will be OFFLINE/ERROR here, which is expected: this machine has no `bettermc` container.

## Deploy to the Ubuntu Minecraft host

Images go to Docker Hub as:

- `nicknats/block-ops-web`
- `nicknats/block-ops-backend`

`tecnativa/docker-socket-proxy` is already on Docker Hub; do not push that one.

### On this PC (build + push)

Log in once:

```bash
docker login
```

Then from Git Bash:

```bash
./scripts/build-and-push.sh
```

That builds and publishes `nicknats/block-ops-web:latest` and `nicknats/block-ops-backend:latest`. Pass a tag if you want something other than `latest`:

```bash
./scripts/build-and-push.sh 1.0.1
```

Equivalent manual commands:

```bash
docker compose build web backend
docker compose push web backend
```

### On Ubuntu (pull + run)

Copy `compose.yml` and a filled-in `.env` (secrets, RCON password, `ALLOWED_ORIGINS`). You do not need the `web/` or `backend/` source trees on the server.

```bash
docker compose pull
docker compose up -d --no-build
docker network connect block-ops-minecraft bettermc
docker compose exec backend python -m app.cli create-admin --username nick
```

`--no-build` uses the Hub images instead of compiling on the server.

If the Hub repos are private, run `docker login` on Ubuntu first. Public repos can be pulled without login.

## Production (Nginx / HTTPS)

1. Point GoDaddy DNS: A record `mcadmin` → the Ubuntu server's public IP.
2. Confirm `.env` has `SESSION_SECURE=true` and `ALLOWED_ORIGINS=https://mcadmin.nick-hess.com`.
3. Leave FastAPI unpublished. Nginx should proxy only to Next.js on `127.0.0.1:3000`.
4. Copy `deploy/nginx-mcadmin.conf.example` and run:

```bash
sudo certbot --nginx -d mcadmin.nick-hess.com
```

5. Forward WAN 443 to the Ubuntu host. Do not expose 8000, RCON, Docker, or SQLite.

Do not expose FastAPI, SQLite, the Docker proxy, or RCON to the internet.

## Monitor and players

A FastAPI background task runs every 5 seconds whether or not anyone has the site open. It checks Docker, then the Minecraft Java status protocol, then diffs the player list. Joins/leaves are written to SQLite; idle ticks are not.

Open sessions are closed when Minecraft goes unreachable (`SERVER_OFFLINE` or `SERVER_STOP`). After a backend restart, leftover open sessions are reconciled instead of being treated as brand-new joins.

Polling accuracy of about ±5 seconds is expected.
