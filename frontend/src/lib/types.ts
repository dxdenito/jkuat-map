export type Role = "super_admin" | "admin";

export type User = {
  id: number;
  email: string;
  full_name: string;
  role: Role;
};

export function roleLabel(role: Role): string {
  return role === "super_admin" ? "Super admin" : "Admin";
}