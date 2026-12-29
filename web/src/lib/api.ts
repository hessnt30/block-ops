import type {
  Capability,
  CommandResponse,
  LogsResponse,
  Me,
  Role,
  ServerStatus,
  SessionInfo,
  SetupStatus,
  UserInfo,
} from "./types";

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

function post<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.status < 500 && error.status !== 422 && error.message) {
    return error.message;
  }
  return fallback;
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
  setup: () => request<SetupStatus>("/api/auth/setup"),
  changePassword: (newPassword: string, currentPassword?: string) =>
    post<Me>("/api/auth/change-password", { newPassword, currentPassword }),
  changeUsername: (username: string) => post<Me>("/api/auth/username", { username }),
  sessions: () => request<SessionInfo[]>("/api/auth/sessions"),
  revokeSession: (id: string) => post<{ status: string }>(`/api/auth/sessions/${id}/revoke`),
  revokeOtherSessions: () => post<{ status: string }>("/api/auth/sessions/revoke-others"),
  users: () => request<UserInfo[]>("/api/users"),
  createUser: (username: string, password: string, role: Role) =>
    post<UserInfo>("/api/users", { username, password, role }),
  changeRole: (id: number, role: Role) => post<UserInfo>(`/api/users/${id}/role`, { role }),
  resetPassword: (id: number, password: string) => post<UserInfo>(`/api/users/${id}/reset-password`, { password }),
  deleteUser: (id: number) => post<{ status: string }>(`/api/users/${id}/delete`),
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
