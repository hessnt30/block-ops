"use client";

import { ReactNode, useState } from "react";

import { errorMessage } from "@/lib/api";
import type { Role } from "@/lib/types";

export const inputClass =
  "mt-1 block w-full min-w-0 rounded-lg border border-line bg-white px-3 py-2 text-base font-normal outline-none ring-moss focus:ring-2 sm:text-sm";
export const primaryButton =
  "min-h-10 rounded-lg bg-moss px-4 py-2 text-sm font-medium text-white transition hover:bg-moss-dark disabled:opacity-60";
export const secondaryButton =
  "min-h-10 rounded-lg border border-line px-3 py-2 text-sm hover:bg-paper disabled:opacity-60";
export const dangerButton =
  "min-h-10 rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-60";

export const ROLES: Role[] = ["VIEWER", "MODERATOR", "ADMIN"];

export const ROLE_INFO: Record<Role, { label: string; description: string; style: string }> = {
  VIEWER: { label: "Viewer", description: "Can view status, players, and logs", style: "bg-stone-200 text-stone-700" },
  MODERATOR: {
    label: "Moderator",
    description: "Can also start, stop, and restart the server",
    style: "bg-sky-100 text-sky-800",
  },
  ADMIN: {
    label: "Admin",
    description: "Full access, including commands and user management",
    style: "bg-emerald-100 text-emerald-800",
  },
};

export function RoleBadge({ role }: { role: Role }) {
  return (
    <span
      title={ROLE_INFO[role].description}
      className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${ROLE_INFO[role].style}`}
    >
      {ROLE_INFO[role].label}
    </span>
  );
}

export function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-2xl border border-line bg-card p-4 sm:p-5">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted">{title}</h2>
        {action}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block min-w-0 text-sm font-medium">
      {label}
      {children}
      {hint ? <span className="mt-1 block text-xs font-normal text-muted">{hint}</span> : null}
    </label>
  );
}

export type Feedback = { kind: "ok" | "error"; text: string } | null;

export function FeedbackMessage({ feedback }: { feedback: Feedback }) {
  if (!feedback) return null;
  return feedback.kind === "error" ? (
    <p role="alert" className="text-sm text-red-700">
      {feedback.text}
    </p>
  ) : (
    <p role="status" className="text-sm text-moss">
      {feedback.text}
    </p>
  );
}

export function useAction() {
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  async function run(action: () => Promise<unknown>, success: string, fallback: string) {
    setPending(true);
    setFeedback(null);
    try {
      await action();
      if (success) setFeedback({ kind: "ok", text: success });
      return true;
    } catch (error) {
      setFeedback({ kind: "error", text: errorMessage(error, fallback) });
      return false;
    } finally {
      setPending(false);
    }
  }

  const fail = (text: string) => setFeedback({ kind: "error", text });
  return { pending, feedback, run, fail, clear: () => setFeedback(null) };
}

export function formatDate(value: string | null | undefined): string {
  return value ? new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—";
}
