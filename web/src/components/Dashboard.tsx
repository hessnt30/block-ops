"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { Controls } from "@/components/Controls";
import { LogViewer } from "@/components/LogViewer";
import { StatusBadge } from "@/components/StatusBadge";
import { ApiError, api, hasCapability } from "@/lib/api";
import { formatDuration, formatTimestamp } from "@/lib/format";
import type { Me, ServerState } from "@/lib/types";

export function Dashboard() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const meQuery = useQuery({
    queryKey: ["me"],
    queryFn: api.me,
    retry: false,
  });

  useEffect(() => {
    if (meQuery.error instanceof ApiError && meQuery.error.status === 401) {
      router.replace("/login");
    }
  }, [meQuery.error, router]);

  const statusQuery = useQuery({
    queryKey: ["status"],
    queryFn: api.status,
    enabled: Boolean(meQuery.data),
    refetchInterval: 5000,
  });

  const logsQuery = useQuery({
    queryKey: ["logs"],
    queryFn: api.logs,
    enabled: Boolean(meQuery.data) && hasCapability(meQuery.data, "VIEW_LOGS"),
    refetchInterval: 4000,
  });

  const startMutation = useMutation({
    mutationFn: api.start,
    onSuccess: (data) => queryClient.setQueryData(["status"], data),
  });
  const stopMutation = useMutation({
    mutationFn: api.stop,
    onSuccess: (data) => queryClient.setQueryData(["status"], data),
  });
  const restartMutation = useMutation({
    mutationFn: api.restart,
    onSuccess: (data) => queryClient.setQueryData(["status"], data),
  });

  async function logout() {
    await api.logout();
    router.replace("/login");
  }

  if (meQuery.isLoading || (meQuery.isError && meQuery.error instanceof ApiError && meQuery.error.status === 401)) {
    return <main className="p-8 text-muted">Loading…</main>;
  }

  if (meQuery.isError || !meQuery.data) {
    return <main className="p-8 text-red-700">Could not load your session.</main>;
  }

  const user: Me = meQuery.data;
  const status = statusQuery.data;
  const busy =
    startMutation.isPending ||
    stopMutation.isPending ||
    restartMutation.isPending ||
    status?.state === "STARTING" ||
    status?.state === "STOPPING" ||
    status?.state === "RESTARTING";

  return (
    <div className="min-h-full">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-moss">Home server</p>
              <h1 className="text-2xl font-semibold tracking-tight">Better Minecraft</h1>
            </div>
            {status ? <StatusBadge state={status.state} /> : <StatusBadge state={"OFFLINE" as ServerState} />}
          </div>
          <div className="flex items-center gap-4 text-sm">
            <div className="text-right">
              <div className="font-medium">{user.username}</div>
              <div className="text-xs uppercase tracking-wider text-muted">{user.role}</div>
            </div>
            <button
              type="button"
              onClick={logout}
              className="rounded-lg border border-line px-3 py-1.5 hover:bg-paper"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-5 px-6 py-6 lg:grid-cols-5">
        <section className="rounded-2xl border border-line bg-card p-5 lg:col-span-3">
          <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted">Server information</h2>
          {statusQuery.isError ? (
            <p className="mt-4 text-sm text-red-700">Could not load server status.</p>
          ) : (
            <dl className="mt-4 grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
              <Info label="Minecraft" value={status?.minecraftOnline ? "Responding" : "Unreachable"} />
              <Info label="Docker" value={status?.dockerState ?? "unknown"} />
              <Info label="Players" value={`${status?.playersOnline ?? 0} / ${status?.playersMax ?? 0}`} />
              <Info label="Latency" value={status?.latencyMs != null ? `${status.latencyMs} ms` : "—"} />
              <Info label="Uptime" value={formatDuration(status?.uptimeSeconds)} />
              <Info label="Last check" value={formatTimestamp(status?.lastChecked)} />
            </dl>
          )}
          {status?.message ? <p className="mt-4 text-xs text-muted">{status.message}</p> : null}

          <h3 className="mt-8 text-sm font-semibold uppercase tracking-[0.18em] text-muted">
            Online players
            <span className="ml-2 font-normal tracking-normal text-ink">
              {status?.playersOnline ?? 0} / {status?.playersMax ?? 0}
            </span>
          </h3>
          <div className="mt-3 divide-y divide-line">
            {status?.players.length ? (
              status.players.map((player) => (
                <div key={`${player.id}-${player.username}`} className="flex items-center justify-between py-2">
                  <span className="font-medium">{player.username}</span>
                  <span className="font-mono text-sm text-muted">{formatDuration(player.sessionSeconds)}</span>
                </div>
              ))
            ) : (
              <p className="py-3 text-sm text-muted">Nobody is online.</p>
            )}
          </div>
        </section>

        <div className="lg:col-span-2">
          <Controls
            busy={Boolean(busy)}
            canControl={hasCapability(user, "CONTROL_SERVER")}
            canCommand={hasCapability(user, "SEND_COMMAND")}
            state={status?.state ?? "OFFLINE"}
            onStart={() => startMutation.mutate()}
            onStop={() => stopMutation.mutate()}
            onRestart={() => restartMutation.mutate()}
            onCommand={async (command) => {
              const result = await api.command(command);
              return result.response;
            }}
          />
        </div>

        <section className="rounded-2xl border border-line bg-card p-5 lg:col-span-5">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-muted">Logs</h2>
          <LogViewer lines={logsQuery.data?.lines ?? []} />
        </section>
      </main>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-muted">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}
