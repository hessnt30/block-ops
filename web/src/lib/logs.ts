export type LogLevel = "TRACE" | "DEBUG" | "INFO" | "WARN" | "ERROR" | "FATAL";

export type LogEntry = {
  id: string;
  time: string | null;
  level: LogLevel | null;
  thread: string | null;
  source: string | null;
  message: string;
  details: string[];
  raw: string[];
};

const ESC = "\u001b";
// Terminal escape sequences: OSC titles/links, CSI colors and cursor moves, and two-byte escapes.
const OSC = new RegExp(`${ESC}\\][^\\u0007${ESC}]*(?:\\u0007|${ESC}\\\\)?`, "g");
const CSI = new RegExp(`(?:${ESC}\\[|\\u009b)[0-?]*[ -/]*[@-~]`, "g");
const OTHER_ESC = new RegExp(`${ESC}[ -/]*[0-~]?`, "g");
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g;
const MINECRAFT_COLOR = /§[0-9a-fk-orx]/gi;

// The interactive console redraws a ">" prompt after every line.
const PROMPT_ONLY = /^\s*(?:>[\s.>…]*|[.…\s]*)$/;

const LEVELS = "TRACE|DEBUG|INFO|WARN|WARNING|ERROR|FATAL|SEVERE";
const TIME = "((?:[^\\]\\[]*?\\s)?\\d{1,2}:\\d{2}:\\d{2}(?:[.,]\\d+)?)";
// [12:00:00] [Server thread/INFO] [minecraft/MinecraftServer]: message
const STANDARD = new RegExp(
  `^\\[${TIME}\\]\\s*\\[(.+?)\\/(${LEVELS})\\]\\s*(?:\\[([^\\]]*)\\])?:?\\s?(.*)$`,
  "i",
);
// [12:00:00 INFO]: message
const COMPACT = new RegExp(`^\\[${TIME} (${LEVELS})\\]:?\\s?(.*)$`, "i");

const TRACE_LINE = /^(?:\s+\S|at\s+\S+\(|Caused by:|Suppressed:|\.\.\.\s*\d+ (?:more|common frames omitted))/;
const EXCEPTION_LINE = /^(?:[\w$]+\.)+[\w$]*(?:Exception|Error|Throwable|Failure)(?::|$)/;

export function cleanLogLine(line: string): string {
  return line
    .replace(OSC, "")
    .replace(CSI, "")
    .replace(OTHER_ESC, "")
    .replace(CONTROL, "")
    .replace(MINECRAFT_COLOR, "")
    .replace(/^>\s*(?=\[)/, "")
    .trimEnd();
}

function normalizeLevel(level: string): LogLevel {
  const upper = level.toUpperCase();
  if (upper === "WARNING") return "WARN";
  if (upper === "SEVERE") return "ERROR";
  return upper as LogLevel;
}

function cleanSource(source: string | undefined): string | null {
  const cleaned = source?.replace(/\/+$/, "").trim();
  return cleaned || null;
}

/** Shortens long logger names such as "minecraft/MinecraftServer" to their last part. */
export function shortSource(source: string): string {
  const last = source.split("/").filter(Boolean).pop() ?? source;
  return /^[a-z0-9_]+(?:\.[\w$]+){2,}$/.test(last) ? (last.split(".").pop() ?? last) : last;
}

export function isProblem(level: LogLevel | null): boolean {
  return level === "WARN" || level === "ERROR" || level === "FATAL";
}

function parseHeader(line: string): Omit<LogEntry, "id"> | null {
  const standard = STANDARD.exec(line);
  if (standard) {
    return {
      time: standard[1],
      thread: standard[2],
      level: normalizeLevel(standard[3]),
      source: cleanSource(standard[4]),
      message: standard[5],
      details: [],
      raw: [line],
    };
  }
  const compact = COMPACT.exec(line);
  if (compact) {
    return {
      time: compact[1],
      thread: null,
      level: normalizeLevel(compact[2]),
      source: null,
      message: compact[3],
      details: [],
      raw: [line],
    };
  }
  return null;
}

function isContinuation(line: string, previous: LogEntry): boolean {
  if (TRACE_LINE.test(line) || EXCEPTION_LINE.test(line)) return true;
  return isProblem(previous.level) && /^(?:[\w$]+\.)+[A-Z][\w$]*(?::|$)/.test(line);
}

export function parseLogs(lines: string[]): LogEntry[] {
  const entries: LogEntry[] = [];
  const seen = new Map<string, number>();

  const add = (entry: Omit<LogEntry, "id">) => {
    const base = entry.raw[0];
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    entries.push({ ...entry, id: `${count}:${base}` });
  };

  for (const rawLine of lines) {
    for (const part of rawLine.split(/\r\n|\r|\n/)) {
      const line = cleanLogLine(part);
      if (PROMPT_ONLY.test(line)) continue;

      const header = parseHeader(line.trimStart());
      if (header) {
        add(header);
        continue;
      }

      const previous = entries[entries.length - 1];
      if (previous && isContinuation(line, previous)) {
        previous.details.push(line);
        previous.raw.push(line);
        continue;
      }

      add({ time: null, level: null, thread: null, source: null, message: line.trim(), details: [], raw: [line] });
    }
  }
  return entries;
}
