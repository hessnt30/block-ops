I want to build V1 of a secure, fully self-hosted web control panel for my modded Minecraft server.

Help me plan the architecture first, then implement it incrementally. Do NOT try to build everything at once.

The main goal is simplicity. This is a home-server application, not an enterprise platform. Everything should run locally without cloud databases, hosted authentication, external APIs, or unnecessary API keys.

# Current Environment

I have an Ubuntu home server running Docker.

My Minecraft server already exists as a SEPARATE Docker Compose project and should remain separate from this application.

Minecraft server:

- Container name: `bettermc`
- Image: `itzg/minecraft-server`
- BetterMC / Forge modded server
- Minecraft port: `25565`
- RCON enabled
- Persistent Minecraft data
- Server may be stopped while the control panel remains running

The new control panel should be its own Docker Compose project.

Eventually it will be available at:

`mcadmin.nick-hess.com`

Public traffic will be:

Internet
→ HTTPS
→ Nginx
→ Next.js

Do NOT expose the backend, SQLite database, Docker API, or RCON publicly.

---

# V1 Architecture

Use TWO application containers:

```text
minecraft-panel
│
├── web
│   └── Next.js
│
└── backend
    └── FastAPI
```

The Minecraft server remains in its existing separate Compose project.

Architecture:

```text
                    PUBLIC

Browser
   │
 HTTPS
   ▼
 Nginx
   │
   ▼
Next.js
   │
────────────────────────────────
             PRIVATE
   │
   ▼
FastAPI Backend
   │
   ├── Authentication
   ├── Authorization / RBAC
   ├── SQLite
   ├── Background Minecraft monitor
   ├── Docker control
   ├── Docker logs
   ├── RCON
   └── Audit logging
          │
          ▼
       BetterMC
```

The backend is the security boundary and source of truth.

Next.js should NOT directly access:

- SQLite
- Docker
- RCON
- Minecraft
- password hashes

All sensitive operations go through FastAPI.

---

# 1. Frontend

Use:

- Next.js
- TypeScript
- App Router
- Tailwind
- React Query where useful

Next.js is primarily the presentation layer.

It should handle:

- login UI
- dashboard
- server status display
- player list
- server controls
- log viewer
- Minecraft command UI
- user/admin UI later
- conditional rendering based on permissions returned by the backend

Next.js should communicate only with the FastAPI backend.

Do NOT use Prisma.

Do NOT use Auth.js.

Do NOT connect Next.js directly to SQLite.

---

# 2. FastAPI Backend

Use Python + FastAPI.

The FastAPI service owns ALL sensitive application logic.

Responsibilities:

- authentication
- sessions
- password verification/hashing
- users
- roles
- authorization
- SQLite
- background Minecraft monitoring
- Minecraft status
- player tracking
- Docker control
- Docker logs
- RCON
- audit logging

The backend should expose a clean REST API consumed by Next.js.

Do not turn the backend into a generic Docker management API.

It exists specifically to manage the `bettermc` server.

---

# 3. SQLite

Use SQLite.

There should NOT be a SQLite Docker container.

SQLite is simply a persistent database file owned by the FastAPI backend.

Something like:

`/app/data/panel.db`

Mount `/app/data` as a persistent Docker volume.

Only FastAPI should access the SQLite database.

Use SQLAlchemy or another appropriate Python ORM.

Use Alembic for migrations if appropriate.

The database should persist if the backend container is rebuilt/recreated.

---

# 4. Authentication

Authentication should be implemented by FastAPI.

Users log in with:

- username
- password

There should be NO public registration.

Initially, provide a safe CLI/bootstrap mechanism to create the first ADMIN account.

Passwords must NEVER be stored plaintext.

Use Argon2id or another appropriate modern password hashing implementation.

Use secure session-based authentication.

Prefer:

- server-side sessions if practical
- secure random session IDs
- HttpOnly cookies
- Secure cookies in production
- SameSite protection
- reasonable expiration
- logout/session invalidation

Do NOT store authentication tokens in localStorage.

Because Nginx will expose the application through HTTPS, design production cookies appropriately.

Explain the CSRF strategy before implementing state-changing endpoints.

---

# 5. Authorization / RBAC

Users have one of three roles:

## VIEWER

Can:

- view server status
- view players
- view logs
- view player history

Cannot:

- start server
- stop server
- restart server
- send Minecraft commands
- manage users

## MODERATOR

Can:

- everything VIEWER can do
- start server
- stop server
- restart server

Cannot:

- send Minecraft commands
- manage users

## ADMIN

Can:

- everything MODERATOR can do
- send Minecraft commands
- eventually manage users

Create centralized capabilities rather than scattering role comparisons throughout the code.

For example:

```text
VIEW_SERVER
VIEW_LOGS
CONTROL_SERVER
SEND_COMMAND
MANAGE_USERS
```

The backend is authoritative.

Conditional rendering in Next.js is ONLY for UX.

Every FastAPI endpoint must independently authenticate and authorize the request.

Example:

```text
POST /server/restart

Unauthenticated → 401
VIEWER → 403
MODERATOR → allowed
ADMIN → allowed
```

Never trust a role or permission sent from the browser.

---

# 6. Minecraft Monitoring

The FastAPI backend should contain a persistent background monitoring service.

This monitor runs independently of web clients.

It MUST continue monitoring Minecraft when nobody has the website open.

Approximately every 5 seconds:

1. Determine whether the Minecraft server is actually responding.
2. Retrieve Minecraft status.
3. Retrieve online/max player count.
4. Retrieve player names when available.
5. Record latency if useful.
6. Compare current players against previous known state.
7. Persist player session changes.

Do NOT use an external Minecraft status API.

Query the Minecraft server locally using the Minecraft protocol with an appropriate Python library.

The frontend should NOT trigger this monitoring.

The monitor starts with the FastAPI application/container and runs continuously.

---

# 7. Docker State vs Minecraft State

Docker running does NOT mean Minecraft is ready.

Track both.

Examples:

```text
Docker stopped
Minecraft unreachable
→ OFFLINE

Docker running
Minecraft unreachable
→ STARTING

Docker running
Minecraft responding
→ ONLINE

Restart requested
→ RESTARTING
```

Create a sensible server-state model such as:

- OFFLINE
- STARTING
- ONLINE
- STOPPING
- RESTARTING
- ERROR

The dashboard should show the actual Minecraft state prominently.

---

# 8. Current Status Cache

The backend monitor runs every \~5 seconds.

Keep the latest Minecraft state in backend memory.

For example:

```json
{
  "state": "ONLINE",
  "dockerRunning": true,
  "minecraftOnline": true,
  "playersOnline": 3,
  "playersMax": 10,
  "players": [
    "hittermcgee",
    "Steve",
    "Bob"
  ],
  "latency": 24,
  "lastChecked": "..."
}
```

When Next.js requests server status, FastAPI can return this latest known state rather than performing another Minecraft ping for every browser request.

This prevents multiple clients from generating duplicate Minecraft status requests.

---

# 9. Player Tracking

Do NOT create a custom Forge mod for V1.

Use the background Minecraft status polling system.

Every \~5 seconds:

```text
previous players
vs
current players
```

Detect joins and leaves.

Example:

```text
Previous:
Nick
Bob

Current:
Nick
Bob
Steve

→ Steve joined
```

Then:

```text
Previous:
Nick
Bob
Steve

Current:
Nick
Steve

→ Bob left
```

Do NOT write a database snapshot every five seconds.

Only persist meaningful player/session changes.

Store Minecraft players separately from web application users.

A Minecraft player's UUID should be used as the canonical identity when available. Usernames can change.

Suggested conceptual models:

## MinecraftPlayer

- id
- uuid
- current_username
- first_seen_at
- last_seen_at

## PlayerSession

- id
- player_id
- joined_at
- left_at
- end_reason if useful

This should eventually allow:

- currently online
- first seen
- last seen
- current session duration
- total playtime
- number of sessions

Polling accuracy of approximately ±5 seconds is perfectly acceptable.

---

# 10. Monitoring Failure/Reconciliation

Account for abnormal shutdowns.

Example:

Nick joins.

Database:

```text
joined_at = 8:00 PM
left_at = NULL
```

Then the Minecraft container crashes or the host loses power.

No normal leave event exists.

The monitoring system should reconcile open sessions when Minecraft transitions from online to offline.

Possible end reasons:

```text
NORMAL
SERVER_STOP
SERVER_OFFLINE
RECONCILED
```

Do not overengineer this, but avoid leaving sessions permanently open.

Likewise, after the backend restarts, its in-memory player state will be empty.

On startup, reconcile the current Minecraft player list with any open database sessions rather than blindly treating everyone as a brand-new join.

---

# 11. Docker Control

The backend should support:

- get `bettermc` container state
- start `bettermc`
- stop `bettermc`
- restart `bettermc`
- retrieve recent logs

The backend MUST only operate on the configured Minecraft container.

Example environment variable:

```text
MINECRAFT_CONTAINER=bettermc
```

Do NOT accept a container name from API requests.

Never expose arbitrary Docker operations.

Never execute user-provided shell commands.

Before implementing this, explain the security implications of:

`/var/run/docker.sock`

Mounting the Docker socket gives the backend significant control over the host.

Recommend an appropriate V1 solution such as:

- direct Docker socket with strict backend implementation
- Docker socket proxy with limited API access
- another narrow host-side mechanism

Favor security without making this home-server project unnecessarily complicated.

---

# 12. Minecraft Server Controls

Expose backend operations for:

- Start
- Stop
- Restart

Require `CONTROL_SERVER`.

The UI should disable controls while an operation is underway.

Prevent obvious button/request spam.

Stop/restart should be graceful.

Minecraft world data must be given time to save.

Prefer appropriate RCON/server shutdown behavior or Docker's graceful stop mechanism.

Do NOT normally use:

`docker kill`

---

# 13. RCON

Use an appropriate Python RCON library.

ADMIN users with `SEND_COMMAND` permission can send ONE Minecraft command at a time.

Examples:

```text
weather clear
```

```text
say Server restarting soon
```

This is a Minecraft console, NOT a Linux shell.

Never implement this as something like:

```text
os.system(...)
subprocess(... user_input ...)
docker exec ... + user_input
```

User commands should be passed directly through an RCON protocol library.

Return the RCON response to the frontend.

---

# 14. Docker Logs

Provide a backend endpoint for recent `bettermc` logs.

V1:

- last \~300-500 lines
- read-only
- frontend polls periodically
- monospace scrollable display

Do NOT build WebSockets/SSE initially unless there is a compelling reason.

We can add streaming later.

VIEWER, MODERATOR and ADMIN can view logs.

---

# 15. Audit Logging

Create an AuditLog database model.

Record actions such as:

- successful login
- failed login where practical
- logout
- server start
- server stop
- server restart
- Minecraft command sent
- user creation
- role changes

Useful fields:

- id
- user_id when applicable
- action
- timestamp
- IP address when reasonably available
- metadata

Never log:

- plaintext passwords
- password hashes
- session IDs
- auth cookies
- RCON password

Minecraft commands MAY be included in audit history.

---

# 16. Secrets

Use environment variables and/or Docker secrets where appropriate.

Potential secrets:

- application/session secret
- RCON password

Provide:

`.env.example`

Never commit the actual `.env`.

Do not expose RCON publicly.

Do not expose the Docker API publicly.

Do not expose SQLite.

---

# 17. Docker Compose

The control panel should be its own Compose project.

Conceptually:

```text
~/minecraft-panel/

compose.yml
.env

web/
    Dockerfile
    ...

backend/
    Dockerfile
    ...
```

Services:

```text
web
backend
```

SQLite should live in a persistent Docker volume mounted only into the backend.

Example concept:

```text
panel-data:/app/data
```

The backend should NOT publish a public host port unless required for local development.

Next.js communicates with the backend over a private Docker network.

The Minecraft server remains here separately:

```text
~/better-mc-2/
```

with its own Compose project.

Do NOT combine BetterMC into the control-panel Compose file.

---

# 18. Cross-Compose Minecraft Communication

Because BetterMC is in another Compose project, explicitly plan how the backend will communicate with it.

We need:

- Docker control of the `bettermc` container
- Minecraft protocol status checks
- RCON access

Recommend the cleanest networking approach.

Do NOT expose RCON to the public internet.

If a shared internal Docker network is appropriate, explain and configure it safely.

---

# 19. Nginx

Production traffic should be:

```text
Internet
    ↓
mcadmin.nick-hess.com
    ↓
Router :443
    ↓
Nginx
    ↓
Next.js
```

Only Nginx should be publicly reachable for the web application.

Provide production instructions later for:

- GoDaddy DNS record
- Nginx reverse proxy
- Let's Encrypt / Certbot
- HTTP → HTTPS redirect
- proxy headers

Do not expose FastAPI directly to the internet.

---

# 20. UI

Build a clean dashboard - not dark mode.

Main page should include:

## Header

Better Minecraft

Prominent state badge:

```text
ONLINE
STARTING
OFFLINE
STOPPING
RESTARTING
ERROR
```

User area:

```text
Nick
ADMIN
Logout
```

## Server Information

Show:

- Docker state
- Minecraft state
- players online / max
- latency
- server uptime if practical
- last status check

## Online Players

Example:

```text
Players                    3 / 10

hittermcgee       1h 42m
Steve               38m
Bob                 12m
```

Current session duration can come from the database.

Eventually clicking a player could show historical information, but don't overbuild that initially.

## Controls

For users with `CONTROL_SERVER`:

- Start
- Stop
- Restart

Use confirmation dialogs for Stop/Restart if appropriate.

## Logs

Scrollable console-style log viewer.

## Command Input

ADMIN / `SEND_COMMAND` only.

One text input.

One Send button.

Show returned RCON response.

---

# 21. API Design

Before implementation, propose a clean API.

Something conceptually similar to:

```text
POST /auth/login
POST /auth/logout
GET  /auth/me

GET  /server/status
POST /server/start
POST /server/stop
POST /server/restart

GET  /server/logs

POST /server/command

GET  /players
GET  /players/{id}

GET  /audit
```

These are examples, not strict requirements.

Design the API before implementing it.

Use sensible Pydantic request/response models.

---

# 22. Security Requirements

Security matters because this application can ultimately control Docker and execute Minecraft administrative commands.

Important rules:

1. FastAPI is the authoritative security boundary.
2. Never trust permissions supplied by Next.js/browser.
3. Every protected backend endpoint performs authorization.
4. No arbitrary Docker operations.
5. No arbitrary host shell execution.
6. Never interpolate browser input into shell commands.
7. RCON commands go through an RCON library.
8. Container name is server configuration, not user input.
9. Passwords are securely hashed.
10. Sessions use secure cookies.
11. Implement CSRF protection appropriately.
12. Rate-limit login attempts.
13. Rate-limit or lock server control operations enough to prevent spam.
14. Validate API inputs.
15. Keep FastAPI inaccessible from the public internet.
16. Keep RCON inaccessible from the public internet.
17. Keep Docker API inaccessible from the public internet.
18. Never commit secrets.
19. Audit privileged actions.
20. Prefer least privilege where practical.

Do not add complicated security infrastructure simply for the sake of it. Explain meaningful risks and choose reasonable protections for a private home-server application exposed through HTTPS.

---

# 23. V1 Scope

V1 SHOULD include:

- Next.js frontend
- FastAPI backend
- SQLite
- persistent database volume
- login/logout
- local users
- password hashing
- sessions
- VIEWER/MODERATOR/ADMIN roles
- centralized capabilities
- dashboard
- Docker state
- actual Minecraft status
- always-running \~5-second status monitor
- online player list
- player join/leave detection
- player sessions/playtime
- start
- stop
- restart
- recent Docker logs
- one-at-a-time RCON commands
- audit logging
- Docker deployment
- Nginx reverse proxy instructions
- HTTPS/Let's Encrypt instructions

V1 should NOT include:

- multiple Minecraft servers
- Forge companion mod
- external Minecraft status API
- PostgreSQL/MySQL
- cloud database
- Auth.js
- Prisma
- public registration
- email/password reset
- mod management
- file browser
- world editing
- backup management UI
- live WebSocket terminal
- detailed metrics
- CPU/RAM graphs
- Discord integration
- Redis
- Kubernetes
- unnecessary microservices

Design things cleanly enough that future features can be added without implementing them now.

---

# 24. Development Approach

DO NOT immediately generate the entire project.

Start by planning.

First:

1. Inspect the repository/environment if available.
2. Restate the proposed architecture.
3. Propose the directory structure.
4. Define trust/security boundaries.
5. Design FastAPI authentication/session handling.
6. Design centralized RBAC/capabilities.
7. Decide how FastAPI safely accesses Docker.
8. Decide how FastAPI communicates with BetterMC for status + RCON across Compose projects.
9. Design the SQLite schema.
10. Design the player-monitoring lifecycle.
11. Design the REST API.
12. Design how Next.js communicates with FastAPI.
13. Design the Docker Compose networking.
14. Identify security concerns.
15. Give me a phased implementation plan.

Do not write significant implementation code until this architecture has been reviewed.

After planning, implement in small testable phases.

A reasonable implementation order might be:

Phase 1:

- project structure
- Docker Compose
- FastAPI health endpoint
- Next.js → FastAPI communication
- persistent SQLite

Phase 2:

- users
- password hashing
- login/logout
- sessions
- roles/capabilities

Phase 3:

- Minecraft background monitor
- Docker state
- Minecraft protocol status
- current players

Phase 4:

- player persistence
- join/leave detection
- sessions
- playtime
- restart reconciliation

Phase 5:

- start/stop/restart
- graceful shutdown
- operation locking

Phase 6:

- Docker logs
- RCON command execution

Phase 7:

- audit logging
- security review
- rate limiting

Phase 8:

- dashboard polish
- role-based conditional UI

Phase 9:

- production Docker deployment
- Nginx
- GoDaddy DNS
- Let's Encrypt HTTPS

Keep the implementation readable and maintainable.

When making a security-sensitive or architectural decision, briefly explain WHY.

If something I'm requesting creates unnecessary complexity, point it out rather than blindly implementing it.

The goal is a secure but straightforward Minecraft control panel that I can understand, maintain, and expand myself.
