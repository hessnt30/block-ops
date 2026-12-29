"use client";

import { useQuery } from "@tanstack/react-query";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { PersonalSettings } from "@/components/account/PersonalSettings";
import { UserManagement } from "@/components/account/UserManagement";
import { ApiError, api, hasCapability } from "@/lib/api";

export default function AccountPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"account" | "users">("account");
  const meQuery = useQuery({ queryKey: ["me"], queryFn: api.me, retry: false });

  const signedOut = meQuery.error instanceof ApiError && meQuery.error.status === 401;
  const mustChange = Boolean(meQuery.data?.mustChangePassword);

  useEffect(() => {
    if (signedOut) router.replace("/login");
    else if (mustChange) router.replace("/");
  }, [signedOut, mustChange, router]);

  if (meQuery.isLoading || signedOut || mustChange) {
    return <main className="p-4 text-muted sm:p-8">Loading…</main>;
  }
  if (meQuery.isError || !meQuery.data) {
    return <main className="p-4 text-red-700 sm:p-8">Could not load your session.</main>;
  }

  const user = meQuery.data;
  const canManage = hasCapability(user, "MANAGE_USERS");
  const showUsers = canManage && tab === "users";

  async function logout() {
    await api.logout();
    router.replace("/login");
  }

  const tabs = [
    { id: "account", label: "My account" },
    { id: "users", label: "Users" },
  ] as const;

  return (
    <div className="min-h-full">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 text-sm sm:px-6 sm:py-4">
          <Link href="/" className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <Image
              src="/android-chrome-192x192.png"
              alt=""
              width={36}
              height={36}
              loading="eager"
              className="size-8 shrink-0 sm:size-9"
            />
            <span className="truncate text-xl font-semibold tracking-tight sm:text-2xl">BlockOps</span>
          </Link>
          <div className="flex shrink-0 gap-2">
            <Link href="/" className="rounded-lg border border-line px-3 py-2 hover:bg-paper">
              Dashboard
            </Link>
            <button type="button" onClick={logout} className="rounded-lg border border-line px-3 py-2 hover:bg-paper">
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{showUsers ? "User management" : "My account"}</h1>
          {canManage ? (
            <div role="tablist" aria-label="Account sections" className="flex rounded-lg border border-line bg-card p-1">
              {tabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  onClick={() => setTab(item.id)}
                  className={`rounded-md px-4 py-1.5 text-sm font-medium ${
                    tab === item.id ? "bg-moss text-white" : "text-muted hover:text-ink"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        {showUsers ? <UserManagement currentUserId={user.id} /> : <PersonalSettings user={user} />}
      </main>
    </div>
  );
}
