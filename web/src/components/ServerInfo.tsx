import type { ReactNode } from "react";

import { formatDuration, formatTimestamp } from "@/lib/format";
import type { ServerStatus } from "@/lib/types";

type Tone = "good" | "warn" | "bad" | "idle";

const dotStyles: Record<Tone, string> = {
  good: "bg-emerald-500 ring-emerald-500/20",
  warn: "bg-amber-500 ring-amber-500/20",
  bad: "bg-red-500 ring-red-500/20",
  idle: "bg-stone-400 ring-stone-400/20",
};

const iconStyles: Record<Tone, string> = {
  good: "bg-emerald-100 text-emerald-700",
  warn: "bg-amber-100 text-amber-700",
  bad: "bg-red-100 text-red-700",
  idle: "bg-stone-200/70 text-stone-600",
};

const avatarStyles = [
  "bg-emerald-100 text-emerald-800",
  "bg-sky-100 text-sky-800",
  "bg-amber-100 text-amber-800",
  "bg-violet-100 text-violet-800",
  "bg-rose-100 text-rose-800",
  "bg-teal-100 text-teal-800",
];

const dockerLabels: Record<string, string> = {
  running: "Running",
  exited: "Stopped",
  created: "Created",
  restarting: "Restarting",
  paused: "Paused",
  removing: "Removing",
  dead: "Dead",
  not_found: "Not found",
  error: "Error",
  unknown: "Unknown",
};

function minecraftTone(status: ServerStatus): Tone {
  if (status.minecraftOnline) return "good";
  if (status.state === "ERROR") return "bad";
  if (status.dockerRunning) return "warn";
  return "idle";
}

function dockerTone(status: ServerStatus): Tone {
  if (status.dockerRunning) return "good";
  if (status.dockerState === "error" || status.dockerState === "dead") return "bad";
  if (["restarting", "paused", "removing"].includes(status.dockerState)) return "warn";
  return "idle";
}

function dockerLabel(state: string): string {
  return dockerLabels[state] ?? state.charAt(0).toUpperCase() + state.slice(1).replace(/_/g, " ");
}

function formatUptime(seconds: number | null): string {
  if (seconds != null && seconds >= 86400) {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    return `${days}d ${hours}h`;
  }
  return formatDuration(seconds);
}

function formatCheckTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  if (date.toDateString() !== new Date().toDateString()) return formatTimestamp(value);
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
}

function avatarStyle(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return avatarStyles[hash % avatarStyles.length];
}

export function ServerInfo({ status, isError }: { status: ServerStatus | undefined; isError: boolean }) {
  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-line bg-card p-4 sm:p-5 lg:flex-1 lg:p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted">Server information</h2>
        {status && !isError ? (
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <ClockIcon className="size-3.5" />
            <span>
              <span className="lg:max-xl:sr-only">Last check </span>
              <time
                dateTime={status.lastChecked}
                title={`Last check: ${formatTimestamp(status.lastChecked)}`}
                className="font-medium tabular-nums text-ink"
              >
                {formatCheckTime(status.lastChecked)}
              </time>
            </span>
          </p>
        ) : null}
      </div>

      {isError ? (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Could not load server status.
        </p>
      ) : status ? (
        <ServerDetails status={status} />
      ) : (
        <div className="mt-4 space-y-3" aria-busy="true" aria-label="Loading server status">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="h-12 animate-pulse rounded-xl bg-paper sm:h-16" />
            <div className="h-12 animate-pulse rounded-xl bg-paper sm:h-16" />
          </div>
          <div className="h-24 animate-pulse rounded-xl bg-paper" />
        </div>
      )}
    </section>
  );
}

function ServerDetails({ status }: { status: ServerStatus }) {
  const capacity =
    status.playersMax > 0 ? Math.min(100, (status.playersOnline / status.playersMax) * 100) : 0;
  const unnamed = Math.max(0, status.playersOnline - status.players.length);

  return (
    <>
      <dl className="mt-4 grid shrink-0 gap-2 sm:grid-cols-2 sm:gap-3 lg:mt-3 lg:gap-2">
        <HealthTile
          label="Minecraft"
          value={status.minecraftOnline ? "Responding" : "Unreachable"}
          tone={minecraftTone(status)}
          icon={<CubeIcon className="size-5" />}
        />
        <HealthTile
          label="Docker"
          value={dockerLabel(status.dockerState)}
          tone={dockerTone(status)}
          icon={<ContainerIcon className="size-5" />}
        />
      </dl>

      <dl className="mt-2 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line/80 bg-line/70 shrink-0 sm:mt-3 sm:grid-cols-[1.3fr_1fr_1fr] lg:mt-2 lg:grid-cols-[auto_auto_auto]">
        <div className="col-span-2 min-w-0 bg-white px-4 py-3 sm:col-span-1 lg:px-3 lg:py-2">
          <MetricLabel icon={<UsersIcon className="size-3.5" />}>Players</MetricLabel>
          <dd className="mt-1.5 whitespace-nowrap lg:mt-1">
            <span className="text-2xl font-semibold leading-none tracking-tight tabular-nums lg:text-lg xl:text-xl">
              {status.playersOnline}
            </span>
            <span className="ml-1 text-sm text-muted tabular-nums">
              / {status.playersMax > 0 ? status.playersMax : "—"}
            </span>
            <span aria-hidden="true" className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-paper lg:mt-1.5">
              <span
                className="block h-full rounded-full bg-moss transition-[width] duration-500"
                style={{ width: `${capacity}%` }}
              />
            </span>
          </dd>
        </div>
        <Metric
          label="Uptime"
          icon={<PowerIcon className="size-3.5" />}
          value={formatUptime(status.uptimeSeconds)}
          muted={status.uptimeSeconds == null}
        />
        <Metric
          label="Latency"
          icon={<PulseIcon className="size-3.5" />}
          value={status.latencyMs != null ? String(Math.round(status.latencyMs)) : "—"}
          unit={status.latencyMs != null ? "ms" : undefined}
          muted={status.latencyMs == null}
        />
      </dl>

      {status.message ? (
        <div
          className={`mt-3 flex shrink-0 gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-5 lg:mt-2 lg:py-2 ${
            status.state === "ERROR"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          <AlertIcon className="mt-0.5 size-4 shrink-0" />
          <p className="min-w-0 [overflow-wrap:anywhere] lg:max-h-20 lg:overflow-y-auto">{status.message}</p>
        </div>
      ) : null}

      <div
        className={`mt-5 flex flex-1 flex-col lg:mt-3 lg:flex-[1_1_0] ${
          !status.players.length ? "lg:min-h-24" : unnamed > 0 ? "lg:min-h-32" : "lg:min-h-26"
        }`}
      >
        <h3 className="shrink-0 text-sm font-semibold uppercase tracking-[0.18em] text-muted">Online players</h3>
        {status.players.length ? (
          <ul className="mt-3 grid max-h-72 content-start gap-2 overflow-y-auto sm:grid-cols-2 lg:mt-2 lg:max-h-none lg:min-h-0 lg:flex-[0_1_auto] lg:gap-1.5">
            {status.players.map((player) => (
              <li
                key={`${player.id}-${player.username}`}
                className="flex items-center gap-3 rounded-xl border border-line/70 bg-white px-2.5 py-2 lg:gap-2 lg:px-2 lg:py-1.5"
              >
                <span
                  aria-hidden="true"
                  className={`flex size-8 shrink-0 lg:size-6 lg:rounded-md lg:text-xs items-center justify-center rounded-lg text-sm font-semibold uppercase ${avatarStyle(player.username)}`}
                >
                  {player.username.replace(/^[^a-z0-9]+/i, "").charAt(0) || "?"}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium" title={player.username}>
                  {player.username}
                </span>
                <span className="shrink-0 pr-1 text-xs tabular-nums text-muted">
                  {formatDuration(player.sessionSeconds)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-3 flex flex-1 items-center justify-center gap-2 rounded-xl border border-dashed border-line px-4 py-5 text-sm text-muted lg:mt-2 lg:py-2">
            <UsersIcon className="size-4 shrink-0 opacity-70" />
            <p>
              {unnamed > 0
                ? "Player names are unavailable."
                : status.minecraftOnline
                  ? "Nobody is online."
                  : "Players will show up here once the server is online."}
            </p>
          </div>
        )}
        {status.players.length > 0 && unnamed > 0 ? (
          <p className="mt-2 shrink-0 text-xs text-muted">
            +{unnamed} more {unnamed === 1 ? "player" : "players"} online
          </p>
        ) : null}
      </div>
    </>
  );
}

function HealthTile({ label, value, tone, icon }: { label: string; value: string; tone: Tone; icon: ReactNode }) {
  return (
    <div className="relative flex min-h-12 min-w-0 items-center justify-between gap-3 rounded-xl border border-line/80 bg-white py-2 pl-12 pr-3 sm:block sm:py-3 sm:pl-15 lg:py-1.5 lg:pl-13">
      <span
        aria-hidden="true"
        className={`absolute left-2.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg sm:left-3 sm:size-9 lg:left-2.5 lg:size-8 [&>svg]:size-4 sm:[&>svg]:size-5 lg:[&>svg]:size-4.5 ${iconStyles[tone]}`}
      >
        {icon}
      </span>
      <dt className="text-sm text-muted sm:text-xs">{label}</dt>
      <dd className="flex min-w-0 items-center gap-2 text-sm font-semibold sm:mt-0.5">
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ring-4 ${dotStyles[tone]}`} />
        <span className="truncate">{value}</span>
      </dd>
    </div>
  );
}

function MetricLabel({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <dt className="flex items-center gap-1.5 text-xs text-muted">
      {icon}
      {children}
    </dt>
  );
}

function Metric({
  label,
  icon,
  value,
  unit,
  muted,
}: {
  label: string;
  icon: ReactNode;
  value: string;
  unit?: string;
  muted: boolean;
}) {
  return (
    <div className="min-w-0 bg-white px-4 py-3 lg:px-3 lg:py-2">
      <MetricLabel icon={icon}>{label}</MetricLabel>
      <dd className="mt-1.5 truncate lg:mt-1">
        <span
          className={`text-2xl font-semibold leading-none tracking-tight tabular-nums lg:text-lg xl:text-xl ${muted ? "text-stone-400" : ""}`}
        >
          {value}
        </span>
        {unit ? <span className="ml-1 text-sm text-muted">{unit}</span> : null}
      </dd>
    </div>
  );
}

type IconProps = { className?: string };

function Icon({ className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {children}
    </svg>
  );
}

function CubeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z" />
      <path d="m4 7.5 8 4.5 8-4.5M12 12v9" />
    </Icon>
  );
}

function ContainerIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M7.5 10v4M12 10v4M16.5 10v4" />
    </Icon>
  );
}

function UsersIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.3a6.5 6.5 0 0 1 3.5 5.7" />
    </Icon>
  );
}

function PowerIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3v8M6.6 6.6a8 8 0 1 0 10.8 0" />
    </Icon>
  );
}

function PulseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 12h4l3-7 4 14 3-7h4" />
    </Icon>
  );
}

function ClockIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </Icon>
  );
}

function AlertIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M10.3 4.3 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9.5v4M12 17h.01" />
    </Icon>
  );
}
