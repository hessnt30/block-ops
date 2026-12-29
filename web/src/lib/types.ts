export type Capability =
  | "VIEW_SERVER"
  | "VIEW_LOGS"
  | "VIEW_PLAYERS"
  | "CONTROL_SERVER"
  | "SEND_COMMAND"
  | "MANAGE_USERS"
  | "VIEW_AUDIT";

export type Role = "VIEWER" | "MODERATOR" | "ADMIN";

export type ServerState =
  | "ONLINE"
  | "STARTING"
  | "OFFLINE"
  | "STOPPING"
  | "RESTARTING"
  | "ERROR";

export type Me = {
  id: number;
  username: string;
  role: Role;
  capabilities: Capability[];
  mustChangePassword?: boolean;
  createdAt?: string | null;
};

export type SessionInfo = {
  id: string;
  current: boolean;
  createdAt: string;
  expiresAt: string;
  ipAddress: string | null;
  userAgent: string | null;
};

export type UserInfo = {
  id: number;
  username: string;
  role: Role;
  mustChangePassword: boolean;
  createdAt: string;
  lastLoginAt: string | null;
};

export type SetupStatus = {
  defaultCredentialsActive: boolean;
};

export type OnlinePlayer = {
  id: number;
  username: string;
  uuid: string | null;
  sessionSeconds: number;
};

export type ServerStatus = {
  state: ServerState;
  dockerRunning: boolean;
  dockerState: string;
  minecraftOnline: boolean;
  playersOnline: number;
  playersMax: number;
  players: OnlinePlayer[];
  latencyMs: number | null;
  uptimeSeconds: number | null;
  lastChecked: string;
  message: string | null;
};

export type LogsResponse = {
  lines: string[];
};

export type CommandResponse = {
  command: string;
  response: string;
};
