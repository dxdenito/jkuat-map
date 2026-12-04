from enum import StrEnum


class Role(StrEnum):
    SUPER_ADMIN = "super_admin"
    ADMIN = "admin"


class Permission(StrEnum):
    MAP_EDIT = "map.edit"
    MAP_PUBLISH = "map.publish"
    CONTENT_EDIT = "content.edit"
    USERS_MANAGE = "users.manage"
    SETTINGS_MANAGE = "settings.manage"
    AUDIT_VIEW = "audit.view"


ROLE_PERMISSIONS: dict[Role, frozenset[Permission]] = {
    Role.SUPER_ADMIN: frozenset(Permission),
    Role.ADMIN: frozenset(
        {Permission.MAP_EDIT, Permission.MAP_PUBLISH, Permission.CONTENT_EDIT}
    ),
}


def has_permission(role: str, permission: Permission) -> bool:
    try:
        return permission in ROLE_PERMISSIONS[Role(role)]
    except (KeyError, ValueError):
        return False