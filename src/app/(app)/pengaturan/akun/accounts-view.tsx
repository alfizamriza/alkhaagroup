"use client";

import { KeyRound, Plus, Power, UserCog, Users } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { DataCard } from "@/components/ui/data-card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, FormMessage, Input, Select } from "@/components/ui/field";
import { FilterBar } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page-header";
import { PillButton } from "@/components/ui/pill-button";
import { StatNumber } from "@/components/ui/stat-number";
import { ROLE_LABEL, ROLES, type Role } from "@/lib/auth/roles";
import {
  createAccount,
  resetPassword,
  setActive,
  updateRole,
  type ActionState,
} from "./actions";
import { createAccountSchema, passwordSchema } from "./schemas";

export type Account = {
  id: string;
  fullName: string;
  email: string | null;
  role: Role;
  isActive: boolean;
};

type Mode =
  | { type: "create" }
  | { type: "role"; account: Account }
  | { type: "password"; account: Account }
  | { type: "active"; account: Account }
  | null;

const smallBtn =
  "inline-flex min-h-11 items-center gap-1.5 rounded-chip bg-bg px-3 text-xs font-semibold hover:bg-line disabled:cursor-not-allowed disabled:opacity-40";

export function AccountsView({
  accounts,
  meId,
  configError,
}: {
  accounts: Account[];
  meId: string;
  configError?: string;
}) {
  const [filter, setFilter] = useState("semua");
  const [mode, setMode] = useState<Mode>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const close = () => setMode(null);
  const done = (message?: string) => {
    setMode(null);
    if (message) setNotice(message);
  };

  const visible = accounts.filter((a) =>
    filter === "semua" ? true : filter === "nonaktif" ? !a.isActive : a.role === filter && a.isActive,
  );
  const activeCount = accounts.filter((a) => a.isActive).length;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Akun"
        action={
          <PillButton
            icon={<Plus className="size-4" aria-hidden />}
            onClick={() => {
              setNotice(null);
              setMode({ type: "create" });
            }}
          >
            Tambah Akun
          </PillButton>
        }
        stats={
          <>
            <StatNumber value={String(accounts.length)} label="Akun" />
            <StatNumber value={String(activeCount)} label="Aktif" tone="ok" />
            <StatNumber value={String(accounts.length - activeCount)} label="Nonaktif" tone="neutral" />
          </>
        }
      />

      {configError && <FormMessage tone="error">{configError}</FormMessage>}
      {notice && <FormMessage tone="success">{notice}</FormMessage>}

      <FilterBar
        label="Filter akun"
        onChange={setFilter}
        options={[
          { value: "semua", label: "Semua" },
          ...ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] })),
          { value: "nonaktif", label: "Nonaktif", tone: "neutral" as const },
        ]}
      />

      {visible.length === 0 ? (
        <div className="rounded-card bg-surface p-5">
          <EmptyState icon={<Users className="size-6" aria-hidden />} title="Tidak ada akun pada filter ini" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((a) => {
            const isMe = a.id === meId;
            return (
              <DataCard
                key={a.id}
                title={a.fullName}
                subtitle={a.email ?? "Email tidak ditemukan"}
                tags={isMe ? [ROLE_LABEL[a.role], "Akun Anda"] : [ROLE_LABEL[a.role]]}
                status={a.isActive ? { tone: "ok", label: "Aktif" } : { tone: "neutral", label: "Nonaktif" }}
                menu={null}
                footer={
                  <>
                    <button
                      type="button"
                      className={smallBtn}
                      disabled={isMe}
                      title={isMe ? "Tidak bisa mengubah role akun sendiri" : undefined}
                      onClick={() => setMode({ type: "role", account: a })}
                    >
                      <UserCog className="size-4" aria-hidden /> Ubah role
                    </button>
                    <button
                      type="button"
                      className={smallBtn}
                      onClick={() => setMode({ type: "password", account: a })}
                    >
                      <KeyRound className="size-4" aria-hidden /> Reset password
                    </button>
                    <button
                      type="button"
                      className={smallBtn}
                      disabled={isMe}
                      title={isMe ? "Tidak bisa menonaktifkan akun sendiri" : undefined}
                      onClick={() => setMode({ type: "active", account: a })}
                    >
                      <Power className="size-4" aria-hidden /> {a.isActive ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                  </>
                }
              />
            );
          })}
        </div>
      )}

      <Dialog open={mode?.type === "create"} onClose={close} title="Tambah akun" description="Akun langsung bisa dipakai untuk masuk.">
        <CreateForm onDone={done} />
      </Dialog>
      <Dialog
        open={mode?.type === "role"}
        onClose={close}
        title="Ubah role"
        description={mode?.type === "role" ? mode.account.fullName : undefined}
      >
        {mode?.type === "role" && <RoleForm account={mode.account} onDone={done} />}
      </Dialog>
      <Dialog
        open={mode?.type === "password"}
        onClose={close}
        title="Reset password"
        description={mode?.type === "password" ? mode.account.fullName : undefined}
      >
        {mode?.type === "password" && <PasswordForm account={mode.account} onDone={done} />}
      </Dialog>
      <Dialog
        open={mode?.type === "active"}
        onClose={close}
        title={mode?.type === "active" && mode.account.isActive ? "Nonaktifkan akun?" : "Aktifkan akun?"}
        description={mode?.type === "active" ? mode.account.fullName : undefined}
      >
        {mode?.type === "active" && <ActiveForm account={mode.account} onDone={done} onCancel={close} />}
      </Dialog>
    </div>
  );
}

/** Calls onDone once when the action succeeds. */
function useDone(state: ActionState, onDone: (m?: string) => void) {
  useEffect(() => {
    if (state.ok) onDone(state.message);
  }, [state, onDone]);
}

function CreateForm({ onDone }: { onDone: (m?: string) => void }) {
  const [clientErrors, setClientErrors] = useState<Record<string, string | undefined>>({});
  const [state, action, pending] = useActionState(createAccount, {});
  useDone(state, onDone);
  const errors = { ...state.fieldErrors, ...clientErrors };

  return (
    <form
      action={action}
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        const fd = new FormData(e.currentTarget);
        const parsed = createAccountSchema.safeParse(Object.fromEntries(fd));
        if (!parsed.success) {
          e.preventDefault();
          const f: Record<string, string> = {};
          for (const issue of parsed.error.issues) {
            const key = String(issue.path[0]);
            f[key] ??= issue.message;
          }
          setClientErrors(f);
        } else {
          setClientErrors({});
        }
      }}
    >
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <Field label="Nama lengkap" htmlFor="fullName" error={errors.fullName}>
        <Input id="fullName" name="fullName" autoComplete="off" aria-invalid={!!errors.fullName || undefined} />
      </Field>
      <Field label="Email" htmlFor="new-email" error={errors.email}>
        <Input id="new-email" name="email" type="email" autoComplete="off" aria-invalid={!!errors.email || undefined} />
      </Field>
      <Field label="Role" htmlFor="new-role" error={errors.role}>
        <Select id="new-role" name="role" defaultValue="kasir_barber">
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Password awal" htmlFor="new-password" error={errors.password} hint="Minimal 8 karakter.">
        <Input
          id="new-password"
          name="password"
          type="password"
          autoComplete="new-password"
          aria-invalid={!!errors.password || undefined}
        />
      </Field>
      <PillButton type="submit" disabled={pending} className="mt-2 w-full">
        {pending ? "Menyimpan…" : "Buat akun"}
      </PillButton>
    </form>
  );
}

function RoleForm({ account, onDone }: { account: Account; onDone: (m?: string) => void }) {
  const [state, action, pending] = useActionState(updateRole, {});
  useDone(state, onDone);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={account.id} />
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <Field label="Role" htmlFor="edit-role" error={state.fieldErrors?.role}>
        <Select id="edit-role" name="role" defaultValue={account.role}>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </Select>
      </Field>
      <PillButton type="submit" disabled={pending} className="w-full">
        {pending ? "Menyimpan…" : "Simpan role"}
      </PillButton>
    </form>
  );
}

function PasswordForm({ account, onDone }: { account: Account; onDone: (m?: string) => void }) {
  const [clientError, setClientError] = useState<string>();
  const [state, action, pending] = useActionState(resetPassword, {});
  useDone(state, onDone);
  const error = clientError ?? state.fieldErrors?.password;
  return (
    <form
      action={action}
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        const r = passwordSchema.safeParse(new FormData(e.currentTarget).get("password"));
        if (!r.success) {
          e.preventDefault();
          setClientError(r.error.issues[0]?.message);
        } else setClientError(undefined);
      }}
    >
      <input type="hidden" name="id" value={account.id} />
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <Field label="Password baru" htmlFor="reset-password" error={error} hint="Minimal 8 karakter.">
        <Input
          id="reset-password"
          name="password"
          type="password"
          autoComplete="new-password"
          aria-invalid={!!error || undefined}
        />
      </Field>
      <PillButton type="submit" disabled={pending} className="w-full">
        {pending ? "Menyimpan…" : "Simpan password"}
      </PillButton>
    </form>
  );
}

function ActiveForm({
  account,
  onDone,
  onCancel,
}: {
  account: Account;
  onDone: (m?: string) => void;
  onCancel: () => void;
}) {
  const [state, action, pending] = useActionState(setActive, {});
  useDone(state, onDone);
  const deactivating = account.isActive;
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={account.id} />
      <input type="hidden" name="active" value={deactivating ? "false" : "true"} />
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <p className="text-sm text-muted">
        {deactivating
          ? "Akun tidak bisa masuk dan tidak bisa membaca data apa pun. Riwayat dan log tetap tersimpan."
          : "Akun bisa masuk lagi dengan password yang sama."}
      </p>
      <div className="flex gap-2">
        <PillButton variant="secondary" className="flex-1 bg-bg" onClick={onCancel}>
          Batal
        </PillButton>
        <PillButton type="submit" disabled={pending} className="flex-1">
          {pending ? "Memproses…" : deactivating ? "Nonaktifkan" : "Aktifkan"}
        </PillButton>
      </div>
    </form>
  );
}
