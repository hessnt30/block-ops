import type { Capability, CommandResponse, LogsResponse, Me, ServerStatus } from "./types";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const csrfHeaders = {
  "X-Requested-With": "MinecraftPanel",
};

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("X-Requested-With", csrfHeaders["X-Requested-With"]);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, {
    ...init,
    headers,
    credentials: "include",
  });

  if (!response.ok) {
    let detail = response.statusText;
    try {
      const payload = (await response.json()) as { detail?: unknown };
      if (typeof payload.detail === "string") {
        detail = payload.detail;
      }
    } catch {
      // keep statusText
    }
    throw new ApiError(response.status, detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export function hasCapability(user: Me | null | undefined, capability: Capability): boolean {
  return Boolean(user?.capabilities.includes(capability));
}

export const api = {
  me: () => request<Me>("/api/auth/me"),
  login: (username: string, password: string) =>
    request<Me>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request<{ status: string }>("/api/auth/logout", { method: "POST" }),
  status: () => request<ServerStatus>("/api/server/status"),
  start: () => request<ServerStatus>("/api/server/start", { method: "POST" }),
  stop: () => request<ServerStatus>("/api/server/stop", { method: "POST" }),
  restart: () => request<ServerStatus>("/api/server/restart", { method: "POST" }),
  logs: () => request<LogsResponse>("/api/server/logs"),
  command: (command: string) =>
    request<CommandResponse>("/api/server/command", {
      method: "POST",
      body: JSON.stringify({ command }),
    }),
};
