PASSWORD_MIN = 10
PASSWORD_MAX = 256


def validate_password(value: str) -> str:
    if len(value) < PASSWORD_MIN:
        raise ValueError(f"Use at least {PASSWORD_MIN} characters")
    if len(value) > PASSWORD_MAX:
        raise ValueError(f"Use at most {PASSWORD_MAX} characters")
    if value.isdigit():
        raise ValueError("Use more than digits only")
    return value