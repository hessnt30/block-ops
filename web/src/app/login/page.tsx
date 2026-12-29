"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

import { ApiError, api } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await api.login(username.trim(), password);
      router.replace("/");
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setError("Too many login attempts. Wait a few minutes and try again.");
      } else if (err instanceof ApiError && err.status === 403) {
        setError("Login blocked by CSRF checks. Refresh and try again.");
      } else if (err instanceof ApiError) {
        setError("Invalid username or password.");
      } else {
        setError("Could not reach the control panel.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-full items-center justify-center px-4 py-8 sm:py-16">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md rounded-2xl border border-line bg-card p-5 shadow-[0_20px_50px_rgba(36,48,40,0.08)] sm:p-8"
      >
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-moss">Control panel</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Better Minecraft</h1>
        <p className="mt-2 text-sm text-muted">Sign in with a local account. There is no public registration.</p>

        <label className="mt-8 block text-sm font-medium">
          Username
          <input
            className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2.5 text-base outline-none ring-moss focus:ring-2"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            required
          />
        </label>

        <label className="mt-4 block text-sm font-medium">
          Password
          <input
            type="password"
            className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2.5 text-base outline-none ring-moss focus:ring-2"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
          />
        </label>

        {error ? <p className="mt-4 text-sm text-red-700">{error}</p> : null}

        <button
          type="submit"
          disabled={pending}
          className="mt-6 w-full rounded-lg bg-moss px-4 py-3 font-medium text-white transition hover:bg-moss-dark disabled:opacity-60"
        >
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
