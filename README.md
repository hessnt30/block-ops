# BlockOps

BlockOps is a self-hosted web console for a Minecraft: Java Edition server running in Docker. From one dashboard in your browser you can:

- See whether the server is online, along with its uptime, latency, and player count
- See who is online and how long they have been playing
- Start, stop, and restart the server
- Read, search, and filter the server logs
- Send Minecraft commands to the server
- Give friends their own logins with limited permissions

Everything runs on your own machine. Accounts and player history are stored locally in SQLite, and there is no hosted service or cloud account involved.

## What you will install

This guide sets up two Docker Compose projects side by side in one folder:

```text
~/blockops/
├── .env                  # Minecraft settings and the RCON password
├── docker-compose.yml    # The Minecraft server (itzg/minecraft-server)
├── data/                 # Your world, mods, and server config
├── start.sh              # Starts the Minecraft server
├── stop.sh               # Stops the Minecraft server
└── web-console/
    ├── .env              # BlockOps settings and the same RCON password
    ├── compose.yml       # The BlockOps web UI, backend, and Docker proxy
    └── restart.sh        # Restarts BlockOps
```

The two projects stay separate, so the web console keeps running while Minecraft is stopped. They talk to each other over a private Docker network named `block-ops-minecraft`.

If you already run a Minecraft server in Docker, skip to [Connect an existing server](#connect-an-existing-server).

## Requirements

- **Docker** with Docker Compose v2. Check with `docker compose version`. Install [Docker Engine](https://docs.docker.com/engine/install/) on Linux or [Docker Desktop](https://docs.docker.com/desktop/) on Windows or macOS.
- **A bash shell.** On Windows, run these commands in [Git Bash](https://gitforwindows.org/) or WSL.
- **`curl`**, which most systems already have.
- **Memory.** Plan on about 4 GB of free RAM for a vanilla server and 8 to 12 GB for a large modpack.
- **Free ports:** `25565` for Minecraft and `3000` for the web console.

The prebuilt BlockOps images are for 64-bit Intel and AMD processors (`amd64`). On an ARM machine, such as a Raspberry Pi or an Apple Silicon Mac, see [Build from source](#build-from-source-arm-machines).

On Linux, these commands assume your user can run `docker` without `sudo`. If you get a permission error, follow Docker's [post-installation steps](https://docs.docker.com/engine/install/linux-postinstall/).

## Installation

Run steps 1 and 2 in the same terminal window. Each block can be copied and pasted as a whole.

### 1. Choose your settings

Edit the values below, then run the block.

```bash
INSTALL_DIR="$HOME/blockops"   # Where everything will live
SERVER_NAME="minecraft"        # Docker container name (letters, numbers, dashes)
MC_VERSION="LATEST"            # Minecraft version, such as 1.21.1
MC_MEMORY="4G"                 # RAM for Minecraft
MC_PORT="25565"                # Port players connect to
MC_MOTD="My Minecraft Server"  # Message shown in the server list
MC_MAX_PLAYERS="10"
```

### 2. Create the folder and secrets

This generates a random RCON password, which BlockOps uses to send commands to Minecraft, and writes it to both `.env` files.

```bash
mkdir -p "$INSTALL_DIR/data" "$INSTALL_DIR/web-console"
cd "$INSTALL_DIR"

random_secret() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }

if [ -f .env ]; then
  echo "$INSTALL_DIR/.env already exists. Keeping your current settings."
else
  RCON_PASSWORD="$(random_secret)"

  cat > .env <<EOF
SERVER_NAME=$SERVER_NAME
MC_IMAGE=itzg/minecraft-server:latest
MC_TYPE=VANILLA
MC_VERSION=$MC_VERSION
MC_MEMORY=$MC_MEMORY
MC_PORT=$MC_PORT
MC_MOTD="$MC_MOTD"
MC_MAX_PLAYERS=$MC_MAX_PLAYERS
RCON_PASSWORD=$RCON_PASSWORD
EOF

  cat > web-console/.env <<EOF
SESSION_SECRET=$(random_secret)
SESSION_SECURE=false
ALLOWED_ORIGINS=http://localhost:3000
MINECRAFT_CONTAINER=$SERVER_NAME
MINECRAFT_HOST=$SERVER_NAME
RCON_HOST=$SERVER_NAME
RCON_PASSWORD=$RCON_PASSWORD
EOF

  chmod 600 .env web-console/.env
  unset RCON_PASSWORD
fi
```

Keep both `.env` files private.

### 3. Create the Minecraft server config

By running this setup you agree to the [Minecraft EULA](https://www.minecraft.net/eula).

```bash
cat > docker-compose.yml <<'EOF'
services:
  minecraft:
    image: ${MC_IMAGE}
    container_name: ${SERVER_NAME}
    # on-failure lets the dashboard's Stop button keep the server off.
    restart: on-failure
    stop_grace_period: 60s

    ports:
      # Only the game port is published. RCON (25575) stays inside Docker.
      - "${MC_PORT}:25565"

    environment:
      EULA: "TRUE"
      TYPE: ${MC_TYPE}
      VERSION: ${MC_VERSION}
      MEMORY: ${MC_MEMORY}
      MOTD: ${MC_MOTD}
      MAX_PLAYERS: ${MC_MAX_PLAYERS}
      DIFFICULTY: "normal"
      MODE: "survival"
      PVP: "true"
      ONLINE_MODE: "true"
      ENABLE_RCON: "true"
      RCON_PASSWORD: ${RCON_PASSWORD}

    volumes:
      - ./data:/data

    stdin_open: true
    tty: true

    networks:
      - panel

networks:
  panel:
    name: block-ops-minecraft
    external: true
EOF
```

This creates a vanilla server. To run a modpack, follow [Use a modpack](#use-a-modpack) before you start the server in step 6.

### 4. Add the helper scripts

```bash
cat > start.sh <<'EOF'
#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
docker compose up -d
echo "Minecraft is starting. Watch the logs with: docker compose logs -f"
EOF

cat > stop.sh <<'EOF'
#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
# "stop" keeps the container so BlockOps can start it again later.
docker compose stop
echo "Minecraft stopped."
EOF

cat > web-console/restart.sh <<'EOF'
#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
# Recreating the containers also applies any changes made to .env.
docker compose up -d --no-build --force-recreate
echo "BlockOps restarted."
EOF

chmod +x start.sh stop.sh web-console/restart.sh
```

### 5. Start BlockOps and set your password

Start BlockOps before Minecraft, because BlockOps creates the shared network.

```bash
(
  cd web-console
  curl -fsSL -o compose.yml https://raw.githubusercontent.com/hessnt30/block-ops/main/compose.yml
  docker compose pull
  docker compose up -d --no-build --wait
)
```

On its first start, BlockOps creates a temporary admin account. Open [http://localhost:3000](http://localhost:3000) and sign in with:

- **Username:** `admin`
- **Password:** `changeme`

BlockOps then asks you to choose your own password of at least 8 characters. Do this right away. Until you do, anyone who can reach the console can claim the account.

If other people can already reach this machine, add `DEFAULT_ADMIN_PASSWORD=your-own-temporary-password` to `web-console/.env` before the first start.

### 6. Start Minecraft

```bash
./start.sh
```

The first start downloads Minecraft and generates the world, which usually takes a minute or two. Large modpacks can take 10 minutes or more.

The dashboard shows `STARTING` while the server loads and `ONLINE` when it is ready. To confirm that commands work, send `list` from the command box.

To play, add `localhost` in Minecraft's multiplayer menu. If you changed `MC_PORT`, use `localhost:PORT`.

## Use a modpack

Make these changes before the first start, or back up `data/` first. Changing the type or version of an existing world can break it.

Pick the Java version your Minecraft version needs and set `MC_IMAGE` in `.env`:

| Minecraft version | `MC_IMAGE` |
| --- | --- |
| 26.1 and newer | `itzg/minecraft-server:java25` |
| 1.20.5 to 1.21.x | `itzg/minecraft-server:java21` |
| 1.18 to 1.20.4 | `itzg/minecraft-server:java17` |
| 1.16.5 and older | `itzg/minecraft-server:java8` |

### CurseForge modpack

This example installs Better MC [FORGE] BMC4. Swap in the URL and version of the pack you want.

In `.env`, set:

```ini
MC_IMAGE=itzg/minecraft-server:java17
MC_TYPE=AUTO_CURSEFORGE
MC_VERSION=LATEST
MC_MEMORY=10G
```

In `docker-compose.yml`, add these lines under `environment`:

```yaml
      CF_PAGE_URL: "https://www.curseforge.com/minecraft/modpacks/better-mc-forge-bmc4"
      CF_FILENAME_MATCHER: "v61"
```

`CF_FILENAME_MATCHER` pins the pack version so it does not upgrade unexpectedly. Your players need the same pack version. Leave `MC_VERSION=LATEST`, since the modpack decides the Minecraft version.

The Java 17 and newer images include a CurseForge API key. For older images, or to use your own key from the [CurseForge console](https://console.curseforge.com/), add `CF_API_KEY='your-key'` to `.env` (keep the single quotes) and `CF_API_KEY: ${CF_API_KEY}` under `environment`.

### Modrinth modpack

In `.env`, set `MC_TYPE=MODRINTH` and the matching `MC_IMAGE`. Then add this under `environment`:

```yaml
      MODRINTH_MODPACK: "cobblemon-fabric"
```

See the [itzg/minecraft-server documentation](https://docker-minecraft-server.readthedocs.io/) for every supported server type and option.

## Connect an existing server

BlockOps works with any Minecraft: Java Edition server running in Docker on the same machine. The server needs a fixed `container_name`, RCON enabled with a fixed password, and a connection to the `block-ops-minecraft` network.

1. Create a folder for BlockOps and write its settings. Replace `my-server` with your container's name. The last command prints the generated RCON password.

   ```bash
   mkdir -p ~/web-console && cd ~/web-console
   SERVER_NAME="my-server"
   random_secret() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }

   cat > .env <<EOF
   SESSION_SECRET=$(random_secret)
   SESSION_SECURE=false
   ALLOWED_ORIGINS=http://localhost:3000
   MINECRAFT_CONTAINER=$SERVER_NAME
   MINECRAFT_HOST=$SERVER_NAME
   RCON_HOST=$SERVER_NAME
   RCON_PASSWORD=$(random_secret)
   EOF
   chmod 600 .env
   grep RCON_PASSWORD .env
   ```

   If your server already has a fixed RCON password, put that password in this file.

2. Start BlockOps.

   ```bash
   curl -fsSL -o compose.yml https://raw.githubusercontent.com/hessnt30/block-ops/main/compose.yml
   docker compose pull
   docker compose up -d --no-build --wait
   ```

   Then open [http://localhost:3000](http://localhost:3000), sign in as `admin` with the password `changeme`, and choose a new password.

3. Merge the following into your Minecraft Compose file, keeping your existing settings. The `environment` names are for `itzg/minecraft-server`. For other images, set `enable-rcon=true` and `rcon.password` in `server.properties`.

   ```yaml
   services:
     minecraft:  # use your existing service name
       container_name: my-server
       restart: on-failure
       environment:
         ENABLE_RCON: "true"
         RCON_PASSWORD: "the-same-password"
       networks:
         - panel  # also list any other networks your service needs

   networks:
     panel:
       name: block-ops-minecraft
       external: true
   ```

4. Run `docker compose up -d` in your Minecraft folder to apply the change.

## Everyday use

Run these from `~/blockops`.

| Task | Command |
| --- | --- |
| Start Minecraft | `./start.sh` |
| Stop Minecraft | `./stop.sh` |
| Watch Minecraft logs | `docker compose logs -f --tail 100` |
| Apply changes to `.env` or `docker-compose.yml` | `./start.sh` |
| Restart BlockOps and apply its `.env` changes | `./web-console/restart.sh` |
| Watch BlockOps backend logs | `(cd web-console && docker compose logs -f backend)` |
| Update BlockOps | `(cd web-console && docker compose pull && docker compose up -d --no-build)` |

Use `./stop.sh` or the dashboard to stop Minecraft. `docker compose down` deletes the container, and BlockOps cannot start it again until you run `./start.sh`.

BlockOps starts automatically when the machine boots. If Minecraft is stopped after a reboot, start it from the dashboard or with `./start.sh`.

### Manage your account and users

Open **Account** in the dashboard header to change your username or password and to sign out of other devices.

Admins also get a **Users** tab there, where they can see every account and its role, add users, change roles, reset passwords, and delete accounts. Users who receive a temporary password from an admin must replace it the next time they sign in.

There is no sign-up page. You can also create accounts from the terminal. You will be asked for a password, and nothing appears on screen while you type it.

```bash
(cd web-console && docker compose exec backend python -m app.cli create-user --username friend --role MODERATOR)
```

| Role | View status, players, and logs | Start, stop, restart | Send commands | Manage users |
| --- | --- | --- | --- | --- |
| `VIEWER` | Yes | No | No | No |
| `MODERATOR` | Yes | Yes | No | No |
| `ADMIN` | Yes | Yes | Yes | Yes |

To skip the default `admin` account, run `create-admin --username yourname` in place of `create-user` before your first sign-in. This removes the unused default account.

Admins can also read the audit log of logins, server actions, and commands through the API at `/api/audit`.

### Back up your data

Stop Minecraft, then archive the world:

```bash
./stop.sh
tar -czf "minecraft-backup-$(date +%F).tar.gz" data .env docker-compose.yml
./start.sh
```

BlockOps keeps accounts and player history in the `web-console_panel-data` Docker volume. To copy that database:

```bash
(cd web-console && docker compose exec -T backend python -c "import sqlite3, sys; src = sqlite3.connect('/app/data/panel.db'); dst = sqlite3.connect(':memory:'); src.backup(dst); sys.stdout.buffer.write(dst.serialize())") > "blockops-backup-$(date +%F).db"
```

### Uninstall

```bash
cd ~/blockops
docker compose down
(cd web-console && docker compose down -v)
```

`down -v` permanently deletes BlockOps accounts and player history. Your world remains in `~/blockops/data` until you delete the folder.

## Access from other devices

### On your home network

Other devices on the same network can open `http://YOUR-LAN-IP:3000` and join the game at `YOUR-LAN-IP`. Add that address to `web-console/.env` and apply it:

```ini
ALLOWED_ORIGINS=http://localhost:3000,http://192.168.1.50:3000
```

```bash
./web-console/restart.sh
```

### Letting friends join over the internet

Forward TCP port `25565` on your router to this machine. Turn on a whitelist first by sending these commands from the dashboard:

```text
whitelist add YourFriend
whitelist on
```

### Exposing the web console with HTTPS

Change the default admin password before you expose the console. Plain HTTP sends passwords unencrypted. To reach the console from outside your home, use a VPN such as Tailscale or put it behind HTTPS. These steps use Nginx and Let's Encrypt on Ubuntu or Debian.

1. Create a DNS A record for a domain such as `mcadmin.example.com` pointing at your public IP, and forward ports 80 and 443 to this machine.
2. In `web-console/compose.yml`, change `"3000:3000"` to `"127.0.0.1:3000:3000"` so only Nginx can reach the web UI.
3. In `web-console/.env`, set the following and run `./web-console/restart.sh`:

   ```ini
   SESSION_SECURE=true
   ALLOWED_ORIGINS=https://mcadmin.example.com
   ```

4. Install Nginx and Certbot, create the site, and request a certificate:

   ```bash
   DOMAIN=mcadmin.example.com
   sudo apt install -y nginx certbot python3-certbot-nginx

   sudo tee /etc/nginx/sites-available/blockops > /dev/null <<EOF
   server {
       listen 80;
       listen [::]:80;
       server_name $DOMAIN;
       client_max_body_size 1m;

       location / {
           proxy_pass http://127.0.0.1:3000;
           proxy_http_version 1.1;
           proxy_set_header Host \$host;
           proxy_set_header X-Real-IP \$remote_addr;
           proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto \$scheme;
           proxy_read_timeout 60s;
       }
   }
   EOF

   sudo ln -s /etc/nginx/sites-available/blockops /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d "$DOMAIN" --redirect
   ```

A fuller Nginx example is in [`deploy/nginx-mcadmin.conf.example`](deploy/nginx-mcadmin.conf.example). Never expose RCON (`25575`), the backend (`8000`), or the Docker proxy (`2375`).

## Build from source (ARM machines)

To build the images yourself, run this in place of the first command block in step 5. It clones the repository into `web-console` and keeps the files you already created there.

```bash
mv web-console web-console.tmp
git clone https://github.com/hessnt30/block-ops.git web-console
mv web-console.tmp/.env web-console.tmp/restart.sh web-console/
rmdir web-console.tmp
(cd web-console && docker compose up -d --build --wait)
```

Then continue with your first sign-in. To update later, run `(cd web-console && git pull && docker compose up -d --build)`.

## Configuration reference

BlockOps reads its settings from `web-console/.env`. Only the values written during installation are needed. Everything else has a default, listed in [`.env.example`](.env.example).

| Variable | Default | Purpose |
| --- | --- | --- |
| `MINECRAFT_CONTAINER` | `bettermc` | Name of the Minecraft container to control |
| `MINECRAFT_HOST` | `bettermc` | Hostname used for status checks |
| `MINECRAFT_PORT` | `25565` | Game port inside the container |
| `RCON_HOST` | `bettermc` | Hostname used for commands |
| `RCON_PORT` | `25575` | RCON port inside the container |
| `RCON_PASSWORD` | empty | Must match the Minecraft server's RCON password |
| `DEFAULT_ADMIN_PASSWORD` | `changeme` | Temporary admin password, used only on a fresh install. Leave empty to skip creating the account |
| `SESSION_SECRET` | `change-me-now` | A long random string for this installation |
| `SESSION_SECURE` | `false` | Set to `true` only when using HTTPS |
| `SESSION_TTL_HOURS` | `168` | How long a login lasts |
| `ALLOWED_ORIGINS` | `http://localhost:3000` | Comma-separated URLs used to open the console |
| `MONITOR_INTERVAL_SECONDS` | `5` | How often the server status is checked |
| `DOCKER_STOP_TIMEOUT` | `60` | Seconds to wait for a graceful shutdown |
| `LOG_TAIL_LINES` | `400` | Number of log lines shown |
| `LOGIN_RATE_LIMIT` | `5` | Login attempts allowed per window |
| `LOGIN_RATE_WINDOW_SECONDS` | `900` | Length of the login rate-limit window |
| `IMAGE_TAG` | `latest` | BlockOps image version to run |

`MINECRAFT_PORT` and `RCON_PORT` are the ports inside the container. Leave them alone even if players connect on a different port. To move the web console to another port, change the left side of `"3000:3000"` in `web-console/compose.yml`.

## Troubleshooting

**`network block-ops-minecraft declared as external, but could not be found`**
Start BlockOps first: `(cd web-console && docker compose up -d --no-build)`.

**The dashboard stays on `STARTING` and shows `Temporary failure in name resolution` or `Name or service not known`**
The Minecraft container is not on the shared network. Check the `networks` sections in `docker-compose.yml` and run `./start.sh`. You can confirm with `docker network inspect block-ops-minecraft`. Some older Compose versions drop a second network when recreating a container. Reconnect it with `docker network connect block-ops-minecraft CONTAINER_NAME` and update Docker Compose.

**Docker shows "Not found"**
The container does not exist or its name is different. Run `docker ps -a` and make sure `container_name` matches `MINECRAFT_CONTAINER`, `MINECRAFT_HOST`, and `RCON_HOST`.

**`Could not send the RCON command`**
Make sure the server is `ONLINE` and that `RCON_PASSWORD` is identical in both `.env` files. After fixing it, run `./start.sh` and `./web-console/restart.sh`.

**Minecraft comes back on its own after clicking Stop**
The container's restart policy is `always` or `unless-stopped`. Change it to `restart: on-failure` in the Minecraft Compose file and run `docker compose up -d`.

**Login seems to work but returns to the login page**
`SESSION_SECURE=true` requires HTTPS. Set it to `false` for plain HTTP.

**`Too many login attempts`**
Wait 15 minutes, or run `./web-console/restart.sh` to clear the limit.

**`port is already allocated`**
Another program uses that port. Change `MC_PORT` in `.env`, or the left side of `"3000:3000"` in `web-console/compose.yml`.

**`no matching manifest for linux/arm64`**
Follow [Build from source](#build-from-source-arm-machines).

**A modded server crashes on startup**
Check `docker compose logs --tail 200`. Errors mentioning `UnsupportedClassVersionError` or `ClassMetadataNotFoundException` usually mean the wrong Java version in `MC_IMAGE`.

## How it works

```text
Browser
  │  port 3000
  ▼
web (Next.js) ── /api ──▶ backend (FastAPI) ──▶ SQLite (panel-data volume)
                            │            │
                            │            └──▶ docker-proxy ──▶ Docker Engine
                            │
                            └── block-ops-minecraft network ──▶ Minecraft (25565, RCON 25575)
```

- **web** serves the dashboard and forwards `/api` requests to the backend.
- **backend** handles logins, permissions, monitoring, and server control. It has no published port.
- **docker-proxy** gives the backend limited access to the Docker API.

A background monitor checks the server every 5 seconds, even when nobody has the dashboard open. It records when players join and leave. Player names come from Minecraft's status response, which by default lists at most 12 players.

Stopping from the dashboard sends `stop` over RCON so the world saves cleanly, and falls back to a graceful Docker stop if RCON is unavailable.

### Security

- The default admin is created only when no users exist. Until its password is changed, the backend blocks access to the server. Changing it signs out any other sessions that used the default password.
- Passwords are hashed with Argon2id. Sessions use random tokens in `HttpOnly`, `SameSite=Lax` cookies, and only a SHA-256 hash of each token is stored.
- State-changing requests must include the `X-Requested-With: MinecraftPanel` header or come from an origin in `ALLOWED_ORIGINS`.
- Every API route checks the user's role on the server.
- The backend only controls the container named in `MINECRAFT_CONTAINER`.
- The host's Docker socket is mounted only into `docker-proxy`, which blocks `exec`, image, network, volume, and build operations. The container operations it allows are still powerful, so treat access to the backend as access to the host.

### API

All routes except `/api/health`, `/api/auth/setup`, and `/api/auth/login` require a session. `POST` requests need the `X-Requested-With: MinecraftPanel` header.

```text
GET  /api/health
GET  /api/auth/setup
POST /api/auth/login
POST /api/auth/change-password
POST /api/auth/logout
GET  /api/auth/me
POST /api/auth/username
GET  /api/auth/sessions
POST /api/auth/sessions/{id}/revoke
POST /api/auth/sessions/revoke-others
GET  /api/users
POST /api/users
POST /api/users/{id}/role
POST /api/users/{id}/reset-password
POST /api/users/{id}/delete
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

## Development

```text
compose.yml   BlockOps stack
backend/      FastAPI backend
web/          Next.js frontend
deploy/       Nginx example
scripts/      Image publishing script
```

Run the backend with Python 3.12:

```bash
cp .env.example .env   # then set DATABASE_PATH=./data/panel.db
cd backend
python -m venv .venv
source .venv/bin/activate   # Windows: source .venv/Scripts/activate
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000
```

Run the frontend in a second terminal with Node.js 22:

```bash
cd web
npm install
npm run dev
```

Without the Docker proxy, the dashboard reports an error for the server. To run the backend tests, use `python -m unittest` from `backend/`.

To publish your own images, set `DOCKERHUB_USER` in `.env`, run `docker login`, and then run `./scripts/build-and-push.sh` with an optional tag.
