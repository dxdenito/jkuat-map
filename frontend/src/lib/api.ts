const BASE = "/api/v1";
const NO_RETRY = new Set(["/auth/login", "/auth/refresh", "/auth/logout"]);

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let refreshing: Promise<boolean> | null = null;

function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    refreshing = fetch(`${BASE}/auth/refresh`, { method: "POST" })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function errorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "detail" in data) {
    const detail = (data as { detail: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: unknown };
      if (typeof first?.msg === "string") return first.msg.replace(/^Value error,\s*/, "");
    }
  }
  return fallback;
}

type ApiOptions = { method?: string; json?: unknown };

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = "GET", json } = options;
  const init: RequestInit = {
    method,
    headers: json !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: json !== undefined ? JSON.stringify(json) : undefined,
  };

  let res = await fetch(`${BASE}${path}`, init);
  if (res.status === 401 && !NO_RETRY.has(path) && (await refreshSession())) {
    res = await fetch(`${BASE}${path}`, init);
  }

  const data = await readBody(res);
  if (!res.ok) {
    throw new ApiError(res.status, errorMessage(data, res.statusText || "Request failed"));
  }
  return data as T;
}