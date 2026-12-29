"use client";

import { FormEvent, useState } from "react";

import { ApiError, api } from "@/lib/api";
import type { Me } from "@/lib/types";

const MIN_LENGTH = 8;
const inputClass =
  "mt-1 w-full rounded-lg border border-line bg-white px-3 py-2.5 text-base outline-none ring-moss focus:ring-2";

type Props = {
  username: string;
  onChanged: (user: Me) => void;
  onLogout: () => void;
  onSessionExpired: () => void;
};

export function ChangePassword({ username, onChanged, onLogout, onSessionExpired }: Props) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (password.length < MIN_LENGTH) {
      setError(`Use at least ${MIN_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setError("The passwords do not match.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      onChanged(await api.changePassword(password));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
      } else if (err instanceof ApiError && err.status === 400) {
        setError(err.message);
      } else {
        setError("Could not save your password. Try again.");
      }
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-full items-center justify-center px-4 py-8 sm:py-16">
      <form
        onSubmit={onSubmit}
        noValidate
        className="w-full max-w-md rounded-2xl border border-line bg-card p-5 shadow-[0_20px_50px_rgba(36,48,40,0.08)] sm:p-8"
      >
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-moss">Account setup</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Choose a new password</h1>
        <p className="mt-2 text-sm text-muted">
          Replace the temporary password for <span className="font-medium text-ink">{username}</span> to continue.
          Use at least {MIN_LENGTH} characters.
        </p>

        <input type="text" name="username" value={username} autoComplete="username" readOnly hidden />

        <label className="mt-8 block text-sm font-medium">
          New password
          <input
            type="password"
            className={inputClass}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            maxLength={256}
            autoFocus
            required
          />
        </label>

        <label className="mt-4 block text-sm font-medium">
          Confirm new password
          <input
            type="password"
            className={inputClass}
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            autoComplete="new-password"
            maxLength={256}
            required
          />
        </label>

        {error ? (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={pending}
          className="mt-6 w-full rounded-lg bg-moss px-4 py-3 font-medium text-white transition hover:bg-moss-dark disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save and continue"}
        </button>
        <button
          type="button"
          onClick={onLogout}
          className="mt-3 w-full rounded-lg px-4 py-2 text-sm text-muted hover:bg-paper"
        >
          Logout
        </button>
      </form>
    </main>
  );
}
