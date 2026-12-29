"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useState } from "react";

import { api } from "@/lib/api";
import { formatTimestamp } from "@/lib/format";
import type { Role, UserInfo } from "@/lib/types";

import {
  Card,
  FeedbackMessage,
  Field,
  ROLES,
  ROLE_INFO,
  RoleBadge,
  dangerButton,
  formatDate,
  inputClass,
  primaryButton,
  secondaryButton,
  useAction,
} from "./ui";

function RoleSelect({ value, onChange }: { value: Role; onChange: (role: Role) => void }) {
  return (
    <Field label="Role" hint={ROLE_INFO[value].description}>
      <select className={inputClass} value={value} onChange={(event) => onChange(event.target.value as Role)}>
        {ROLES.map((role) => (
          <option key={role} value={role}>
            {ROLE_INFO[role].label}
          </option>
        ))}
      </select>
    </Field>
  );
}

function TempPasswordField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field label="Temporary password" hint="At least 8 characters. They will choose their own at next sign-in.">
      <input
        type="text"
        className={`${inputClass} font-mono`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
        spellCheck={false}
        minLength={8}
        maxLength={256}
        required
      />
    </Field>
  );
}

export function UserManagement({ currentUserId }: { currentUserId: number }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["users"], queryFn: api.users });
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const users = query.data ?? [];

  async function done(message: string) {
    await queryClient.invalidateQueries({ queryKey: ["users"] });
    setAdding(false);
    setOpenId(null);
    setNotice(message);
  }

  return (
    <Card
      title={query.data ? `Users (${users.length})` : "Users"}
      action={
        adding ? null : (
          <button
            type="button"
            className={primaryButton}
            onClick={() => {
              setAdding(true);
              setOpenId(null);
              setNotice(null);
            }}
          >
            Add user
          </button>
        )
      }
    >
      {adding ? <AddUserForm onDone={done} onCancel={() => setAdding(false)} /> : null}
      {notice ? <FeedbackMessage feedback={{ kind: "ok", text: notice }} /> : null}
      {query.isLoading ? <p className="text-sm text-muted">Loading users…</p> : null}
      {query.isError ? (
        <p role="alert" className="text-sm text-red-700">
          Could not load users.
        </p>
      ) : null}
      <ul className="divide-y divide-line">
        {users.map((user) => {
          const self = user.id === currentUserId;
          const open = openId === user.id;
          return (
            <li key={user.id} className="py-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 md:grid-cols-[minmax(0,1.4fr)_7rem_minmax(0,1fr)_minmax(0,1.2fr)_6rem]">
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {user.username}
                    {self ? <span className="ml-1.5 text-sm font-normal text-muted">(you)</span> : null}
                  </p>
                  {user.mustChangePassword ? (
                    <p className="text-xs text-amber-700">Temporary password</p>
                  ) : null}
                </div>
                <div className="order-3 md:order-none">
                  <RoleBadge role={user.role} />
                </div>
                <p className="order-4 col-span-2 text-xs text-muted md:order-none md:col-span-1 md:text-sm">
                  <span className="md:block md:text-xs">Created </span>
                  <span className="md:text-ink">{formatDate(user.createdAt)}</span>
                </p>
                <p className="order-5 col-span-2 text-xs text-muted md:order-none md:col-span-1 md:text-sm">
                  <span className="md:block md:text-xs">Last sign-in </span>
                  <span className="md:text-ink">
                    {user.lastLoginAt ? formatTimestamp(user.lastLoginAt) : "Never"}
                  </span>
                </p>
                <div className="order-2 justify-self-end md:order-none">
                  {self ? null : (
                    <button
                      type="button"
                      className={secondaryButton}
                      aria-expanded={open}
                      aria-label={`${open ? "Close" : "Manage"} ${user.username}`}
                      onClick={() => {
                        setOpenId(open ? null : user.id);
                        setAdding(false);
                        setNotice(null);
                      }}
                    >
                      {open ? "Close" : "Manage"}
                    </button>
                  )}
                </div>
              </div>
              {open ? <ManageUser user={user} onDone={done} /> : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function AddUserForm({ onDone, onCancel }: { onDone: (message: string) => Promise<void>; onCancel: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("VIEWER");
  const action = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    void action.run(
      async () => {
        const created = await api.createUser(username.trim(), password, role);
        await onDone(`Added ${created.username}.`);
      },
      "",
      "Could not add this user.",
    );
  }

  return (
    <form onSubmit={submit} className="mb-4 space-y-4 rounded-xl border border-line bg-paper/60 p-4">
      <div className="grid items-start gap-3 md:grid-cols-3">
        <Field label="Username">
          <input
            className={inputClass}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="off"
            minLength={3}
            maxLength={64}
            autoFocus
            required
          />
        </Field>
        <TempPasswordField value={password} onChange={setPassword} />
        <RoleSelect value={role} onChange={setRole} />
      </div>
      <FeedbackMessage feedback={action.feedback} />
      <div className="flex gap-2">
        <button type="submit" className={primaryButton} disabled={action.pending}>
          Create user
        </button>
        <button type="button" className={secondaryButton} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function ManageUser({ user, onDone }: { user: UserInfo; onDone: (message: string) => Promise<void> }) {
  const [role, setRole] = useState<Role>(user.role);
  const [password, setPassword] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const action = useAction();

  function saveRole(event: FormEvent) {
    event.preventDefault();
    void action.run(
      async () => {
        await api.changeRole(user.id, role);
        await onDone(`Changed ${user.username}'s role to ${ROLE_INFO[role].label}.`);
      },
      "",
      "Could not change the role.",
    );
  }

  function resetPassword(event: FormEvent) {
    event.preventDefault();
    void action.run(
      async () => {
        await api.resetPassword(user.id, password);
        await onDone(`Reset the password for ${user.username}.`);
      },
      "",
      "Could not reset the password.",
    );
  }

  function remove() {
    void action.run(
      async () => {
        await api.deleteUser(user.id);
        await onDone(`Deleted ${user.username}.`);
      },
      "",
      "Could not delete this user.",
    );
  }

  return (
    <div className="mt-3 space-y-4 rounded-xl border border-line bg-paper/60 p-4">
      <div className="grid items-start gap-4 md:grid-cols-2">
        <form onSubmit={saveRole} className="space-y-3">
          <RoleSelect value={role} onChange={setRole} />
          <button type="submit" className={primaryButton} disabled={action.pending || role === user.role}>
            Save role
          </button>
        </form>
        <form onSubmit={resetPassword} className="space-y-3">
          <TempPasswordField value={password} onChange={setPassword} />
          <button type="submit" className={primaryButton} disabled={action.pending}>
            Reset password
          </button>
        </form>
      </div>
      <FeedbackMessage feedback={action.feedback} />
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
        {confirmDelete ? (
          <>
            <p className="mr-2 text-sm">Permanently delete {user.username}?</p>
            <button
              type="button"
              className="min-h-10 rounded-lg bg-red-700 px-3 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-60"
              disabled={action.pending}
              onClick={remove}
            >
              Yes, delete
            </button>
            <button type="button" className={secondaryButton} onClick={() => setConfirmDelete(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button type="button" className={dangerButton} onClick={() => setConfirmDelete(true)}>
            Delete user
          </button>
        )}
      </div>
    </div>
  );
}
