from typing import Annotated

from pydantic import AfterValidator, Field, StringConstraints


def clean_aliases(values: list[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for value in values:
        item = value.strip()[:120]
        key = item.lower()
        if item and key not in seen:
            seen.add(key)
            result.append(item)
    return result[:20]


AliasList = Annotated[list[str], Field(max_length=50), AfterValidator(clean_aliases)]
Name120 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Name160 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
Name200 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
OptionalName160 = Annotated[str, StringConstraints(strip_whitespace=True, max_length=160)]
Description = Annotated[str, StringConstraints(max_length=4000)]
StyleDict = Annotated[dict, Field(max_length=20)]