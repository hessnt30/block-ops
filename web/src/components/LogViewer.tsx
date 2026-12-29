"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { isProblem, parseLogs, shortSource, type LogEntry, type LogLevel } from "@/lib/logs";

type Filter = "all" | "problems";

const levelStyles: Record<LogLevel, string> = {
  TRACE: "bg-white/5 text-stone-400",
  DEBUG: "bg-white/5 text-stone-400",
  INFO: "bg-emerald-400/10 text-emerald-300",
  WARN: "bg-amber-400/15 text-amber-300",
  ERROR: "bg-red-400/15 text-red-300",
  FATAL: "bg-red-500/30 text-red-200",
};

const rowStyles: Partial<Record<LogLevel, string>> = {
  WARN: "bg-amber-400/[0.06] text-amber-100",
  ERROR: "bg-red-400/[0.08] text-red-100",
  FATAL: "bg-red-400/[0.12] text-red-100",
};

const EMPTY: string[] = [];

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  // The Clipboard API is unavailable over plain HTTP, such as a LAN address.
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  const copied = document.execCommand("copy");
  area.remove();
  if (!copied) throw new Error("Copy failed");
}

export function LogViewer({
  lines = EMPTY,
  loading = false,
  error,
}: {
  lines?: string[];
  loading?: boolean;
  error?: string | null;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const [following, setFollowing] = useState(true);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  const entries = useMemo(() => parseLogs(lines), [lines]);
  const problemCount = useMemo(() => entries.filter((entry) => isProblem(entry.level)).length, [entries]);
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return entries.filter(
      (entry) =>
        (filter === "all" || isProblem(entry.level)) &&
        (!needle || entry.raw.some((line) => line.toLowerCase().includes(needle))),
    );
  }, [entries, filter, query]);

  useLayoutEffect(() => {
    const node = scroller.current;
    if (node && pinned.current) node.scrollTop = node.scrollHeight;
  }, [visible]);

  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    // Keep the newest entries in view when the panel is resized.
    const observer = new ResizeObserver(() => {
      if (pinned.current) node.scrollTop = node.scrollHeight;
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  function followLatest() {
    pinned.current = true;
    setFollowing(true);
  }

  function changeFilter(next: Filter) {
    if (next === filter) return;
    followLatest();
    setFilter(next);
  }

  function onScroll() {
    const node = scroller.current;
    if (!node) return;
    const atBottom = node.scrollHeight - node.scrollTop - node.clientHeight < 40;
    pinned.current = atBottom;
    setFollowing(atBottom);
  }

  function jumpToLatest() {
    const node = scroller.current;
    if (!node) return;
    pinned.current = true;
    setFollowing(true);
    node.scrollTop = node.scrollHeight;
  }

  const toggle = useCallback((id: string) => {
    // Hold position so an opened stack trace stays where the reader clicked.
    pinned.current = false;
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  useLayoutEffect(() => {
    const node = scroller.current;
    if (node && !pinned.current) onScroll();
  }, [expanded]);

  async function copy() {
    try {
      await copyText(visible.flatMap((entry) => entry.raw).join("\n"));
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
    setTimeout(() => setCopyState("idle"), 1500);
  }

  const emptyText = loading
    ? "Loading logs…"
    : error && !entries.length
      ? error
      : entries.length
        ? "No log entries match."
        : "No log lines yet.";

  return (
    <section className="min-w-0 rounded-2xl border border-line bg-card p-4 sm:p-5 lg:flex lg:min-h-0 lg:flex-col lg:p-4">
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted">Logs</h2>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <input
            type="search"
            value={query}
            onChange={(event) => {
              followLatest();
              setQuery(event.target.value);
            }}
            placeholder="Search logs"
            aria-label="Search logs"
            className="min-h-9 w-full min-w-0 rounded-lg border border-line bg-white px-3 py-1.5 text-base outline-none ring-moss focus:ring-2 sm:w-52 sm:text-sm"
          />
          <div role="group" aria-label="Filter logs" className="flex flex-1 rounded-lg border border-line bg-white p-0.5 sm:flex-none">
            <FilterButton active={filter === "all"} onClick={() => changeFilter("all")}>
              All
            </FilterButton>
            <FilterButton active={filter === "problems"} onClick={() => changeFilter("problems")}>
              Issues
              {problemCount > 0 ? (
                <span className="ml-1.5 rounded-full bg-red-100 px-1.5 text-xs font-semibold tabular-nums text-red-700">
                  {problemCount}
                </span>
              ) : null}
            </FilterButton>
          </div>
          <button
            type="button"
            onClick={copy}
            disabled={!visible.length}
            className="min-h-9 rounded-lg border border-line bg-white px-3 py-1.5 hover:bg-paper disabled:opacity-40"
          >
            {copyState === "copied" ? "Copied" : copyState === "failed" ? "Copy failed" : "Copy"}
          </button>
        </div>
      </div>

      <div className="relative lg:min-h-0 lg:flex-1">
        <div
          ref={scroller}
          onScroll={onScroll}
          role="log"
          aria-label="Server logs"
          aria-live="off"
          tabIndex={0}
          className="h-80 overflow-y-auto rounded-xl bg-[#1c2420] py-2 font-mono text-xs leading-5 text-stone-200 [scrollbar-color:#4a5750_transparent] sm:h-[28rem] lg:absolute lg:inset-0 lg:h-auto"
        >
          {visible.length ? (
            visible.map((entry) => (
              <LogRow key={entry.id} entry={entry} open={expanded.has(entry.id)} onToggle={toggle} />
            ))
          ) : (
            <p className="flex h-full items-center justify-center px-4 text-center font-sans text-sm text-stone-400">
              {emptyText}
            </p>
          )}
        </div>
        {!following && visible.length > 0 ? (
          <button
            type="button"
            onClick={jumpToLatest}
            className="absolute bottom-3 right-4 rounded-full bg-card px-3 py-1.5 text-xs font-medium text-ink shadow-lg hover:bg-paper"
          >
            ↓ Latest
          </button>
        ) : null}
      </div>
    </section>
  );
}

function FilterButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex flex-1 items-center justify-center rounded-md px-2.5 py-1 ${
        active ? "bg-paper font-medium text-ink" : "text-muted hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

const LogRow = memo(function LogRow({
  entry,
  open,
  onToggle,
}: {
  entry: LogEntry;
  open: boolean;
  onToggle: (id: string) => void;
}) {
  const tone = (entry.level && rowStyles[entry.level]) ?? "";
  const count = entry.details.length;

  return (
    <div
      className={`flex flex-col gap-x-3 px-3 py-1 hover:bg-white/[0.04] sm:flex-row sm:px-4 sm:py-0.5 ${tone}`}
    >
      {entry.time && entry.level ? (
        <div
          title={entry.thread ? `Thread: ${entry.thread}` : undefined}
          className="flex shrink-0 items-start gap-2 sm:gap-3"
        >
          <span className="whitespace-nowrap tabular-nums text-stone-400">{entry.time}</span>
          <span
            className={`mt-0.5 w-12 rounded text-center text-[10px] font-semibold leading-4 ${levelStyles[entry.level]}`}
          >
            {entry.level}
          </span>
        </div>
      ) : null}
      <div className="min-w-0 flex-1">
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
          {entry.source ? (
            <>
              <span title={entry.source} className="text-sky-300/80">
                {shortSource(entry.source)}
              </span>{" "}
            </>
          ) : null}
          {entry.message}
          {count > 0 ? (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => onToggle(entry.id)}
              className="ml-2 whitespace-nowrap rounded bg-white/10 px-1.5 font-sans text-[11px] leading-5 text-stone-200 hover:bg-white/20"
            >
              {open ? "Hide details" : `Show ${count} more ${count === 1 ? "line" : "lines"}`}
            </button>
          ) : null}
        </p>
        {open && count > 0 ? (
          <pre className="my-1.5 max-h-64 overflow-auto rounded-lg border-l-2 border-white/20 bg-black/25 px-3 py-2 text-[11px] leading-[1.15rem] text-stone-400 [tab-size:2]">
            {entry.details.join("\n")}
          </pre>
        ) : null}
      </div>
    </div>
  );
});
