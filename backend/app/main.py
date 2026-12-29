from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.accounts import seed_default_admin
from app.config import get_settings
from app.database import SessionLocal, init_db
from app.monitor import start_monitor, stop_monitor
from app.routers import audit, auth, players, server, users

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger(__name__)
settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if settings.session_secret in {"change-me-now", "change-me-generate-a-long-random-string"}:
        logger.warning("SESSION_SECRET is using the default value. Set a unique secret before production.")
    init_db()
    with SessionLocal() as db:
        seeded = seed_default_admin(db, settings.default_admin_password)
        if seeded is not None:
            logger.warning(
                "Created temporary admin '%s'. Sign in and change its password before exposing this server.",
                seeded.username,
            )
        db.commit()
    await start_monitor()
    yield
    await stop_monitor()


app = FastAPI(title="Minecraft Panel", lifespan=lifespan)


@app.middleware("http")
async def csrf_origin_guard(request: Request, call_next):
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        origin = request.headers.get("origin")
        requested_with = request.headers.get("x-requested-with")
        header_ok = requested_with == "MinecraftPanel"
        origin_ok = False
        if origin:
            origin_ok = origin in settings.origin_list or "*" in settings.origin_list
        if not header_ok and not origin_ok:
            logger.warning("CSRF check failed origin=%s x-requested-with=%s", origin, requested_with)
            return JSONResponse(status_code=403, content={"detail": "CSRF check failed"})
    return await call_next(request)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


app.include_router(auth.router, prefix="/api")
app.include_router(server.router, prefix="/api")
app.include_router(players.router, prefix="/api")
app.include_router(audit.router, prefix="/api")
app.include_router(users.router, prefix="/api")
