import re

NON_WORD = re.compile(r"[^\w\s]", re.UNICODE)
SPACES = re.compile(r"\s+")


def normalize(value: str) -> str:
    return SPACES.sub(" ", NON_WORD.sub(" ", value.lower())).strip()


def build_search_text(*parts: str | None, aliases: list[str] | None = None) -> str:
    items = [part for part in parts if part]
    if aliases:
        items.extend(aliases)
    return normalize(" ".join(items))


def building_search_text(name: str, code: str, aliases: list[str]) -> str:
    return build_search_text(name, code, aliases=aliases)


def destination_search_text(
    name: str, kind: str, building_name: str, building_code: str, aliases: list[str]
) -> str:
    return build_search_text(
        name, kind.replace("_", " "), building_name, building_code, aliases=aliases
    )

def feature_search_text(name: str, layer: str, aliases: list[str]) -> str:
    if not name:
        return ""
    return build_search_text(name, layer.replace("_", " "), aliases=aliases)