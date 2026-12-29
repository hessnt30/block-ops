from __future__ import annotations

import argparse
import getpass
import sys

from app.database import SessionLocal, init_db
from app.models import Role, User
from app.security import hash_password


def create_user(username: str, password: str, role: Role) -> User:
    if len(username) < 3:
        raise SystemExit("Username must be at least 3 characters")
    if len(password) < 8:
        raise SystemExit("Password must be at least 8 characters")

    init_db()
    db = SessionLocal()
    try:
        existing = db.query(User).filter(User.username == username).one_or_none()
        if existing:
            raise SystemExit(f"User '{username}' already exists")
        user = User(username=username, password_hash=hash_password(password), role=role)
        db.add(user)
        db.commit()
        db.refresh(user)
        print(f"Created {role.value} user '{username}' (id={user.id})")
        return user
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Minecraft panel admin CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    create_admin = sub.add_parser("create-admin", help="Create the first ADMIN account")
    create_admin.add_argument("--username", required=True)
    create_admin.add_argument("--password", help="If omitted, you will be prompted")

    create = sub.add_parser("create-user", help="Create a local user")
    create.add_argument("--username", required=True)
    create.add_argument("--password", help="If omitted, you will be prompted")
    create.add_argument("--role", choices=[role.value for role in Role], default=Role.VIEWER.value)

    args = parser.parse_args()
    password = args.password or getpass.getpass("Password: ")
    if args.command == "create-admin":
        create_user(args.username, password, Role.ADMIN)
    elif args.command == "create-user":
        create_user(args.username, password, Role(args.role))
    else:
        parser.print_help()
        sys.exit(1)


if __name__ == "__main__":
    main()
