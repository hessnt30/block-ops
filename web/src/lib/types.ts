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
