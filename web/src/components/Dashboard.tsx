"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { ChangePassword } from "@/components/ChangePassword";
import { Controls } from "@/components/Controls";
import { LogViewer } from "@/components/LogViewer";
import { ServerInfo } from "@/components/ServerInfo";
import { StatusBadge } from "@/components/StatusBadge";
import { ApiError, api, hasCapability } from "@/lib/api";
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
    enabled: Boolean(meQuery.data) && !meQuery.data?.mustChangePassword,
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
    return <main className="p-4 text-muted sm:p-8">Loading…</main>;
  }

  if (meQuery.isError || !meQuery.data) {
    return <main className="p-4 text-red-700 sm:p-8">Could not load your session.</main>;
  }

  const user: Me = meQuery.data;

  if (user.mustChangePassword) {
    return (
      <ChangePassword
        username={user.username}
        onChanged={(updated) => {
          queryClient.removeQueries({ queryKey: ["setup"] });
          queryClient.setQueryData(["me"], updated);
        }}
        onLogout={logout}
        onSessionExpired={() => router.replace("/login")}
      />
    );
  }

  const status = statusQuery.data;
  const busy =
    startMutation.isPending ||
    stopMutation.isPending ||
    restartMutation.isPending ||
    status?.state === "STARTING" ||
    status?.state === "STOPPING" ||
    status?.state === "RESTARTING";

  return (
    <div className="min-h-full lg:flex lg:h-dvh lg:min-h-[36rem] lg:flex-col">
      <header className="shrink-0 border-b border-line bg-card">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6 sm:py-4 lg:max-w-[100rem] lg:py-2.5">
          <div className="flex min-w-0 items-center justify-between gap-3 sm:justify-start">
            <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
              <Image
                src="/android-chrome-192x192.png"
                alt=""
                width={36}
                height={36}
                loading="eager"
                className="size-8 shrink-0 sm:size-9"
              />
              <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight sm:text-2xl">BlockOps</h1>
            </div>
            {status ? <StatusBadge state={status.state} /> : <StatusBadge state={"OFFLINE" as ServerState} />}
          </div>
          <div className="flex items-center justify-between gap-3 text-sm sm:justify-end sm:gap-4">
            <div className="min-w-0 flex-1 sm:flex-none sm:text-right">
              <div className="truncate font-medium">{user.username}</div>
              <div className="text-xs uppercase tracking-wider text-muted">{user.role}</div>
            </div>
            <div className="flex shrink-0 gap-2">
              <Link href="/account" className="rounded-lg border border-line px-3 py-2 hover:bg-paper">
                {hasCapability(user, "MANAGE_USERS") ? "Account & users" : "Account"}
              </Link>
              <button
                type="button"
                onClick={logout}
                className="rounded-lg border border-line px-3 py-2 hover:bg-paper"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-4 px-4 py-4 sm:gap-5 sm:px-6 sm:py-6 lg:min-h-0 lg:w-full lg:max-w-[100rem] lg:flex-1 lg:grid-cols-[25rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-4 lg:py-4 xl:grid-cols-[28rem_minmax(0,1fr)]">
        <div className="contents lg:flex lg:min-h-0 lg:flex-col lg:gap-4 lg:overflow-y-auto">
          <ServerInfo status={status} isError={statusQuery.isError} />

          <div className="flex min-w-0 shrink-0">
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
        </div>

        <LogViewer
          lines={logsQuery.data?.lines}
          loading={logsQuery.isLoading}
          error={logsQuery.error?.message}
        />
      </main>
    </div>
  );
}
