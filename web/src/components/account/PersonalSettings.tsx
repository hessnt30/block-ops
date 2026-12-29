"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useState } from "react";

import { api } from "@/lib/api";
import { formatTimestamp } from "@/lib/format";
import type { Me } from "@/lib/types";

import {
  Card,
  FeedbackMessage,
  Field,
  ROLE_INFO,
  RoleBadge,
  formatDate,
  inputClass,
  primaryButton,
  secondaryButton,
  useAction,
} from "./ui";

export function PersonalSettings({ user }: { user: Me }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="grid min-w-0 gap-4">
        <ProfileCard user={user} />
        <PasswordCard username={user.username} />
      </div>
      <SessionsCard />
    </div>
  );
}

function ProfileCard({ user }: { user: Me }) {
  const queryClient = useQueryClient();
  const [username, setUsername] = useState(user.username);
  const action = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    void action.run(
      async () => {
        const updated = await api.changeUsername(username.trim());
        queryClient.setQueryData(["me"], updated);
        setUsername(updated.username);
        await queryClient.invalidateQueries({ queryKey: ["users"] });
      },
      "Username updated.",
      "Could not update your username.",
    );
  }

  return (
    <Card title="Profile">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3 text-sm">
        <dt className="text-muted">Role</dt>
        <dd>
          <RoleBadge role={user.role} />
          <p className="mt-1 text-xs text-muted">{ROLE_INFO[user.role].description}</p>
        </dd>
        <dt className="text-muted">Member since</dt>
        <dd>{formatDate(user.createdAt)}</dd>
      </dl>
      <form onSubmit={submit} className="mt-5 space-y-3 border-t border-line pt-5">
        <Field label="Username">
          <input
            className={inputClass}
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              action.clear();
            }}
            autoComplete="username"
            minLength={3}
            maxLength={64}
            required
          />
        </Field>
        <FeedbackMessage feedback={action.feedback} />
        <button
          type="submit"
          className={primaryButton}
          disabled={action.pending || !username.trim() || username.trim() === user.username}
        >
          Save username
        </button>
      </form>
    </Card>
  );
}

function PasswordCard({ username }: { username: string }) {
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const action = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (next !== confirm) {
      action.fail("The new passwords do not match.");
      return;
    }
    void action.run(
      async () => {
        await api.changePassword(next, current);
        setCurrent("");
        setNext("");
        setConfirm("");
        await queryClient.invalidateQueries({ queryKey: ["sessions"] });
      },
      "Password updated. Your other sessions were signed out.",
      "Could not update your password.",
    );
  }

  return (
    <Card title="Password">
      <form onSubmit={submit} className="space-y-3">
        <input type="text" value={username} autoComplete="username" readOnly hidden />
        <Field label="Current password">
          <input
            type="password"
            className={inputClass}
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
            autoComplete="current-password"
            maxLength={256}
            required
          />
        </Field>
        <Field label="New password" hint="At least 8 characters.">
          <input
            type="password"
            className={inputClass}
            value={next}
            onChange={(event) => setNext(event.target.value)}
            autoComplete="new-password"
            minLength={8}
            maxLength={256}
            required
          />
        </Field>
        <Field label="Confirm new password">
          <input
            type="password"
            className={inputClass}
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            autoComplete="new-password"
            maxLength={256}
            required
          />
        </Field>
        <FeedbackMessage feedback={action.feedback} />
        <button type="submit" className={primaryButton} disabled={action.pending}>
          Change password
        </button>
      </form>
    </Card>
  );
}

function describeAgent(agent: string | null): string {
  if (!agent) return "Unknown device";
  const browser = /Edg\//.test(agent)
    ? "Edge"
    : /OPR\//.test(agent)
      ? "Opera"
      : /Firefox\//.test(agent)
        ? "Firefox"
        : /Chrome\//.test(agent)
          ? "Chrome"
          : /Safari\//.test(agent)
            ? "Safari"
            : null;
  const os = /iPhone|iPad/.test(agent)
    ? "iOS"
    : /Android/.test(agent)
      ? "Android"
      : /Windows/.test(agent)
        ? "Windows"
        : /Mac OS X/.test(agent)
          ? "macOS"
          : /Linux/.test(agent)
            ? "Linux"
            : null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os ?? agent.slice(0, 40);
}

function SessionsCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["sessions"], queryFn: api.sessions });
  const action = useAction();
  const sessions = query.data ?? [];
  const hasOthers = sessions.some((session) => !session.current);

  function revoke(call: () => Promise<unknown>, success: string) {
    void action.run(
      async () => {
        try {
          await call();
        } finally {
          await queryClient.invalidateQueries({ queryKey: ["sessions"] });
        }
      },
      success,
      "Could not sign out that session.",
    );
  }

  return (
    <Card
      title="Active sessions"
      action={
        hasOthers ? (
          <button
            type="button"
            className={secondaryButton}
            disabled={action.pending}
            onClick={() => revoke(api.revokeOtherSessions, "Signed out of all other sessions.")}
          >
            Sign out others
          </button>
        ) : null
      }
    >
      {query.isLoading ? <p className="text-sm text-muted">Loading sessions…</p> : null}
      {query.isError ? (
        <p role="alert" className="text-sm text-red-700">
          Could not load your sessions.
        </p>
      ) : null}
      <FeedbackMessage feedback={action.feedback} />
      <ul className="divide-y divide-line">
        {sessions.map((session) => (
          <li key={session.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{describeAgent(session.userAgent)}</p>
              <p className="text-xs text-muted">
                Signed in {formatTimestamp(session.createdAt)}
                {session.ipAddress ? ` · ${session.ipAddress}` : ""}
              </p>
            </div>
            {session.current ? (
              <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                This device
              </span>
            ) : (
              <button
                type="button"
                className={`${secondaryButton} shrink-0`}
                disabled={action.pending}
                onClick={() => revoke(() => api.revokeSession(session.id), "Session signed out.")}
              >
                Sign out
              </button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
