import type { ServerState } from "@/lib/types";

const styles: Record<ServerState, string> = {
  ONLINE: "bg-emerald-100 text-emerald-800 ring-emerald-300",
  STARTING: "bg-amber-100 text-amber-800 ring-amber-300",
  OFFLINE: "bg-stone-200 text-stone-700 ring-stone-300",
  STOPPING: "bg-orange-100 text-orange-800 ring-orange-300",
  RESTARTING: "bg-sky-100 text-sky-800 ring-sky-300",
  ERROR: "bg-red-100 text-red-800 ring-red-300",
};

export function StatusBadge({ state }: { state: ServerState }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold tracking-wide ring-1 sm:px-3 sm:text-sm ${styles[state]}`}
    >
      {state}
    </span>
  );
}
