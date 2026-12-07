export type Role = "super_admin" | "admin";

export type User = {
  id: number;
  email: string;
  full_name: string;
  role: Role;
  must_change_password: boolean;
};

export function roleLabel(role: Role): string {
  return role === "super_admin" ? "Super admin" : "Admin";
}

export type AuditLog = {
  id: number;
  created_at: string;
  actor_id: number | null;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  outcome: string;
  ip: string | null;
  user_agent: string | null;
  request_id: string;
  method: string;
  path: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  meta: Record<string, unknown>;
};

export type EmailSecurity = "none" | "starttls" | "ssl";

export type EmailSettings = {
  enabled: boolean;
  host: string;
  port: number;
  security: EmailSecurity;
  username: string;
  password_set: boolean;
  from_address: string;
  from_name: string;
};

export type AppNotification = {
  id: number;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
};