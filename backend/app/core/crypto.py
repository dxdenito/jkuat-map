from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings

fernet = Fernet(settings.encryption_key.encode())


def encrypt(value: str) -> str:
    return fernet.encrypt(value.encode()).decode()


def decrypt(token: str) -> str | None:
    try:
        return fernet.decrypt(token.encode()).decode()
    except InvalidToken:
        return None