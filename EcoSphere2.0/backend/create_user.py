"""Create an EcoSphere account interactively on the deployment host."""

import argparse
import asyncio
import uuid
from getpass import getpass

from sqlalchemy import select

from backend.api.auth import UserCreate, hash_password
from backend.db.database import AsyncSessionLocal, User, UserRole


async def create_user(data: UserCreate, role: UserRole) -> None:
    async with AsyncSessionLocal() as db:
        if await db.scalar(select(User.id).where(User.email == data.email)):
            raise SystemExit("An account with this email already exists.")
        db.add(User(
            id=str(uuid.uuid4()), email=data.email, name=data.name, hashed_password=hash_password(data.password),
            role=role,
        ))
        await db.commit()
    print(f"Created {role.value} account for {data.email}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", required=True)
    parser.add_argument("--role", choices=[role.value for role in UserRole], default="citizen")
    args = parser.parse_args()
    password = getpass("EcoSphere password: ")
    if password != getpass("Confirm password: "):
        raise SystemExit("Passwords did not match.")
    try:
        user = UserCreate(email=args.email, name=args.name, password=password)
    except ValueError:
        raise SystemExit("Enter a valid email and a password of 8 to 72 UTF-8 bytes.") from None
    asyncio.run(create_user(user, UserRole(args.role)))
