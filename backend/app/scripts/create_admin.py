import asyncio
import sys
from getpass import getpass

from sqlalchemy import select

from app.core.db import SessionLocal, engine
from app.core.security import hash_password
from app.models.user import User


async def create(email: str, password: str) -> str:
    async with SessionLocal() as session:
        result = await session.execute(select(User).where(User.email == email))
        if result.scalar_one_or_none() is not None:
            return "A user with that email already exists"
        session.add(
            User(
                email=email,
                password_hash=hash_password(password),
                full_name="Administrator",
                role="super_admin",
            )
        )
        await session.commit()
    return "Super Admin created"


async def main(email: str):
    password = getpass("Password: ")
    confirm = getpass("Confirm password: ")
    if password != confirm or len(password) < 8:
        print("Passwords must match and be at least 8 characters")
    else:
        print(await create(email.strip().lower(), password))
    await engine.dispose()


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("Usage: python -m app.scripts.create_admin EMAIL")
    else:
        asyncio.run(main(sys.argv[1]))