"use client";

import { FormEvent, useState } from "react";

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
    <section className="rounded-2xl border border-line bg-card p-5">
      <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted">Controls</h2>

      {canControl ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || onlineish}
            onClick={onStart}
            className="rounded-lg bg-moss px-4 py-2 text-sm font-medium text-white hover:bg-moss-dark disabled:opacity-40"
          >
            Start
          </button>
          <button
            type="button"
            disabled={busy || offline}
            onClick={() => setConfirm("stop")}
            className="rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-paper disabled:opacity-40"
          >
            Stop
          </button>
          <button
            type="button"
            disabled={busy || offline}
            onClick={() => setConfirm("restart")}
            className="rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-paper disabled:opacity-40"
          >
            Restart
          </button>
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted">Your role can view the server but cannot start or stop it.</p>
      )}

      {canCommand ? (
        <form onSubmit={submitCommand} className="mt-6">
          <label className="text-sm font-medium">Minecraft command</label>
          <div className="mt-1 flex gap-2">
            <input
              value={command}
              onChange={(event) => setCommand(event.target.value)}
              placeholder="weather clear"
              className="flex-1 rounded-lg border border-line bg-white px-3 py-2 font-mono text-sm outline-none ring-moss focus:ring-2"
            />
            <button
              type="submit"
              disabled={sending || !command.trim()}
              className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
            >
              Send
            </button>
          </div>
          {response ? (
            <pre className="mt-3 overflow-auto rounded-lg bg-paper p-3 font-mono text-xs text-ink">{response}</pre>
          ) : null}
        </form>
      ) : null}

      {confirm ? (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-card p-6 shadow-xl">
            <h3 className="text-lg font-semibold">
              {confirm === "stop" ? "Stop the server?" : "Restart the server?"}
            </h3>
            <p className="mt-2 text-sm text-muted">
              This uses a graceful shutdown so the world has time to save. It does not kill the container.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                className="rounded-lg px-3 py-2 text-sm"
                onClick={() => setConfirm(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded-lg bg-moss px-3 py-2 text-sm font-medium text-white"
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
