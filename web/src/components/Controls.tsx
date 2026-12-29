"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

type Props = {
  busy: boolean;
  canControl: boolean;
  canCommand: boolean;
  state: string;
  onStart: () => void;
  onStop: () => void;
  onRestart: () => void;
  onCommand: (command: string) => Promise<string>;
};

export function Controls({
  busy,
  canControl,
  canCommand,
  state,
  onStart,
  onStop,
  onRestart,
  onCommand,
}: Props) {
  const [confirm, setConfirm] = useState<"stop" | "restart" | null>(null);
  const [command, setCommand] = useState("");
  const [response, setResponse] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const responseRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    // On short desktop screens the sidebar scrolls, so bring new output into view.
    if (response && !sending && window.matchMedia("(min-width: 64rem)").matches) {
      responseRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [response, sending]);

  const offline = state === "OFFLINE";
  const onlineish = state === "ONLINE" || state === "STARTING";

  async function submitCommand(event: FormEvent) {
    event.preventDefault();
    if (!command.trim()) {
      return;
    }
    setSending(true);
    try {
      const result = await onCommand(command.trim());
      setResponse(result || "(no response)");
      setCommand("");
    } catch (error) {
      setResponse(error instanceof Error ? error.message : "Command failed");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="flex h-full w-full flex-col rounded-2xl border border-line bg-card p-4 sm:p-5 lg:p-4">
      <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted">Controls</h2>

      {canControl ? (
        <div className="mt-4 grid grid-cols-3 gap-2 lg:mt-3">
          <button
            type="button"
            disabled={busy || onlineish}
            onClick={onStart}
            className="min-h-11 lg:min-h-10 rounded-lg bg-moss px-2 py-2 text-sm font-medium text-white hover:bg-moss-dark disabled:opacity-40 sm:px-4"
          >
            Start
          </button>
          <button
            type="button"
            disabled={busy || offline}
            onClick={() => setConfirm("stop")}
            className="min-h-11 lg:min-h-10 rounded-lg border border-line px-2 py-2 text-sm font-medium hover:bg-paper disabled:opacity-40 sm:px-4"
          >
            Stop
          </button>
          <button
            type="button"
            disabled={busy || offline}
            onClick={() => setConfirm("restart")}
            className="min-h-11 lg:min-h-10 rounded-lg border border-line px-2 py-2 text-sm font-medium hover:bg-paper disabled:opacity-40 sm:px-4"
          >
            Restart
          </button>
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted">Your role can view the server but cannot start or stop it.</p>
      )}

      {canCommand ? (
        <form onSubmit={submitCommand} className="mt-6 lg:mt-3">
          <label htmlFor="minecraft-command" className="text-sm font-medium lg:sr-only">
            Minecraft command
          </label>
          <div className="mt-1 flex flex-col gap-2 sm:flex-row lg:mt-0">
            <input
              id="minecraft-command"
              value={command}
              onChange={(event) => setCommand(event.target.value)}
              placeholder="Command, e.g. weather clear"
              className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-2.5 font-mono text-base outline-none ring-moss focus:ring-2 sm:text-sm lg:py-2"
            />
            <button
              type="submit"
              disabled={sending || !command.trim()}
              className="min-h-11 lg:min-h-10 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-40 sm:w-auto"
            >
              Send
            </button>
          </div>
          {response ? (
            <pre
              ref={responseRef}
              className="mt-3 overflow-auto break-words whitespace-pre-wrap rounded-lg bg-paper p-3 font-mono text-xs text-ink lg:mt-2 lg:max-h-20 lg:scroll-mb-4 lg:p-2"
            >
              {response}
            </pre>
          ) : null}
        </form>
      ) : null}

      {confirm ? (
        <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/30 p-4 sm:items-center">
          <div className="w-full max-w-sm rounded-2xl bg-card p-5 shadow-xl sm:p-6">
            <h3 className="text-lg font-semibold">
              {confirm === "stop" ? "Stop the server?" : "Restart the server?"}
            </h3>
            <p className="mt-2 text-sm text-muted">
              This uses a graceful shutdown so the world has time to save. It does not kill the container.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
              <button
                type="button"
                className="min-h-11 lg:min-h-10 rounded-lg px-3 py-2 text-sm"
                onClick={() => setConfirm(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="min-h-11 lg:min-h-10 rounded-lg bg-moss px-3 py-2 text-sm font-medium text-white"
                onClick={() => {
                  if (confirm === "stop") {
                    onStop();
                  } else {
                    onRestart();
                  }
                  setConfirm(null);
                }}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
