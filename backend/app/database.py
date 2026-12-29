from collections.abc import Generator
from pathlib import Path

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.config import get_settings
from app.models import Base, enable_sqlite_pragmas

settings = get_settings()


def _sqlite_url(path: str) -> str:
    resolved = Path(path).resolve()
    resolved.parent.mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{resolved.as_posix()}"


engine = create_engine(
    _sqlite_url(settings.database_path),
    connect_args={"check_same_thread": False},
)
enable_sqlite_pragmas(engine)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


def init_db() -> None:
    Base.metadata.create_all(bind=engine)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
        db.commit()
    except HTTPException:
        db.commit()
        raise
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
