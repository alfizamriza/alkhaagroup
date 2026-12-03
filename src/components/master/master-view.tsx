"use client";

import { Pencil, Plus, Power, Trash2 } from "lucide-react";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useFormAction } from "@/lib/use-form-action";
import { DataCard } from "@/components/ui/data-card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, FormMessage, Input, Select } from "@/components/ui/field";
import { FilterBar } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page-header";
import { PillButton } from "@/components/ui/pill-button";
import { RupiahInput } from "@/components/ui/rupiah-input";
import { StatNumber } from "@/components/ui/stat-number";
import type { ActionState } from "@/lib/action-state";

// Generic list + add/edit dialog for simple master data.
// Server Actions are passed in from the page; each one checks requireRole("super_admin").

export type FieldDef =
  | { name: string; label: string; type: "text"; placeholder?: string; hint?: string }
  | { name: string; label: string; type: "textarea"; hint?: string }
  | { name: string; label: string; type: "rupiah"; hint?: string }
  | { name: string; label: string; type: "number"; hint?: string; placeholder?: string }
  | { name: string; label: string; type: "checkbox"; hint?: string }
  | { name: string; label: string; type: "select"; options: { value: string; label: string }[] };

export type MasterItem = {
  id: string;
  title: string;
  subtitle?: string;
  tags?: string[];
  meta?: string;
  /** undefined = entity has no active flag (shows no status). */
  isActive?: boolean;
  /** Form defaults for editing, keyed by field name. */
  values: Record<string, string>;
};

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

type MasterViewProps = {
  title: string;
  addLabel: string;
  itemLabel: string;
  items: MasterItem[];
  fields: FieldDef[];
  saveAction: Action;
  /** Activate/deactivate (is_active). Form fields: id, active. */
  toggleAction?: Action;
  /** Hard delete with confirmation (entities without is_active). Form field: id. */
  deleteAction?: Action;
  deleteWarning?: string;
  /** Filter chips on a field value, e.g. business = kost | barber. */
  filter?: { field: string; options: { value: string; label: string }[] };
  emptyIcon?: ReactNode;
  back?: ReactNode;
};

type Mode = { type: "form"; item?: MasterItem } | { type: "toggle" | "delete"; item: MasterItem } | null;

const smallBtn =
  "inline-flex min-h-11 items-center gap-1.5 rounded-chip bg-bg px-3 text-xs font-semibold hover:bg-line";

export function MasterView(props: MasterViewProps) {
  const { title, addLabel, itemLabel, items, fields, filter } = props;
  const [mode, setMode] = useState<Mode>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filterValue, setFilterValue] = useState("semua");

  const close = () => setMode(null);
  const done = (message?: string) => {
    setMode(null);
    if (message) setNotice(message);
  };

  const visible = items.filter((it) => {
    if (filterValue === "semua") return true;
    if (filterValue === "nonaktif") return it.isActive === false;
    return filter ? it.values[filter.field] === filterValue : true;
  });
  const hasActive = items.some((i) => i.isActive !== undefined);
  const activeCount = items.filter((i) => i.isActive !== false).length;

  return (
    <div className="flex flex-col gap-6">
      {props.back}
      <PageHeader
        title={title}
        action={
          <PillButton
            icon={<Plus className="size-4" aria-hidden />}
            onClick={() => {
              setNotice(null);
              setMode({ type: "form" });
            }}
          >
            {addLabel}
          </PillButton>
        }
        stats={
          hasActive ? (
            <>
              <StatNumber value={String(activeCount)} label="Aktif" tone="ok" />
              <StatNumber value={String(items.length - activeCount)} label="Nonaktif" tone="neutral" />
            </>
          ) : (
            <StatNumber value={String(items.length)} label={itemLabel} />
          )
        }
      />

      {notice && <FormMessage tone="success">{notice}</FormMessage>}

      {(filter || hasActive) && (
        <FilterBar
          label={`Filter ${itemLabel.toLowerCase()}`}
          onChange={setFilterValue}
          options={[
            { value: "semua", label: "Semua" },
            ...(filter?.options ?? []),
            ...(hasActive ? [{ value: "nonaktif", label: "Nonaktif", tone: "neutral" as const }] : []),
          ]}
        />
      )}

      {visible.length === 0 ? (
        <div className="rounded-card bg-surface p-5">
          <EmptyState
            icon={props.emptyIcon}
            title={items.length === 0 ? `Belum ada ${itemLabel.toLowerCase()}` : "Tidak ada data pada filter ini"}
            description={items.length === 0 ? `Klik "${addLabel}" untuk menambah.` : undefined}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((it) => (
            <DataCard
              key={it.id}
              title={it.title}
              subtitle={it.subtitle}
              tags={it.tags}
              meta={it.meta}
              status={
                it.isActive === undefined
                  ? undefined
                  : it.isActive
                    ? { tone: "ok", label: "Aktif" }
                    : { tone: "neutral", label: "Nonaktif" }
              }
              menu={null}
              footer={
                <>
                  <button type="button" className={smallBtn} onClick={() => setMode({ type: "form", item: it })}>
                    <Pencil className="size-4" aria-hidden /> Ubah
                  </button>
                  {props.toggleAction && (
                    <button type="button" className={smallBtn} onClick={() => setMode({ type: "toggle", item: it })}>
                      <Power className="size-4" aria-hidden /> {it.isActive ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                  )}
                  {props.deleteAction && (
                    <button type="button" className={smallBtn} onClick={() => setMode({ type: "delete", item: it })}>
                      <Trash2 className="size-4" aria-hidden /> Hapus
                    </button>
                  )}
                </>
              }
            />
          ))}
        </div>
      )}

      <Dialog
        open={mode?.type === "form"}
        onClose={close}
        title={mode?.type === "form" && mode.item ? `Ubah ${itemLabel.toLowerCase()}` : addLabel}
      >
        {mode?.type === "form" && (
          <MasterForm fields={fields} item={mode.item} action={props.saveAction} onDone={done} />
        )}
      </Dialog>

      <Dialog
        open={mode?.type === "toggle" || mode?.type === "delete"}
        onClose={close}
        title={
          mode?.type === "delete"
            ? `Hapus ${itemLabel.toLowerCase()}?`
            : mode?.type === "toggle" && mode.item.isActive
              ? `Nonaktifkan ${itemLabel.toLowerCase()}?`
              : `Aktifkan ${itemLabel.toLowerCase()}?`
        }
        description={mode && mode.type !== "form" ? mode.item.title : undefined}
      >
        {mode?.type === "toggle" && props.toggleAction && (
          <ConfirmForm
            action={props.toggleAction}
            hidden={{ id: mode.item.id, active: mode.item.isActive ? "false" : "true" }}
            text={
              mode.item.isActive
                ? "Tidak muncul lagi di pilihan baru. Data lama tetap tersimpan dan bisa diaktifkan kembali."
                : "Muncul lagi di pilihan."
            }
            confirmLabel={mode.item.isActive ? "Nonaktifkan" : "Aktifkan"}
            onDone={done}
            onCancel={close}
          />
        )}
        {mode?.type === "delete" && props.deleteAction && (
          <ConfirmForm
            action={props.deleteAction}
            hidden={{ id: mode.item.id }}
            text={props.deleteWarning ?? "Data dihapus permanen."}
            confirmLabel="Hapus"
            onDone={done}
            onCancel={close}
          />
        )}
      </Dialog>
    </div>
  );
}

/** Calls onDone once when the action succeeds. */
function useDone(state: ActionState, onDone: (m?: string) => void) {
  const called = useRef(false);
  useEffect(() => {
    if (state.ok && !called.current) {
      called.current = true;
      onDone(state.message);
    }
  }, [state, onDone]);
}

function MasterForm({
  fields,
  item,
  action,
  onDone,
}: {
  fields: FieldDef[];
  item?: MasterItem;
  action: Action;
  onDone: (m?: string) => void;
}) {
  const [state, onSubmit, pending] = useFormAction(action);
  useDone(state, onDone);
  const err = state.fieldErrors ?? {};

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {item && <input type="hidden" name="id" value={item.id} />}
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      {fields.map((f, i) => {
        const id = `f-${f.name}`;
        const value = item?.values[f.name] ?? "";
        const invalid = err[f.name] ? true : undefined;
        const describedBy = err[f.name] ? `${id}-error` : undefined;
        return (
          <Field key={f.name} label={f.label} htmlFor={id} error={err[f.name]} hint={"hint" in f ? f.hint : undefined}>
            {f.type === "text" && (
              <Input
                id={id}
                name={f.name}
                defaultValue={value}
                placeholder={f.placeholder}
                autoFocus={i === 0}
                aria-invalid={invalid}
                aria-describedby={describedBy}
              />
            )}
            {f.type === "textarea" && (
              <textarea
                id={id}
                name={f.name}
                defaultValue={value}
                rows={3}
                aria-invalid={invalid}
                aria-describedby={describedBy}
                className="w-full rounded-input bg-bg px-4 py-3 text-sm outline-none focus:bg-surface focus:ring-2 focus:ring-ink aria-invalid:ring-2 aria-invalid:ring-danger"
              />
            )}
            {f.type === "number" && (
              <Input
                id={id}
                name={f.name}
                defaultValue={value}
                inputMode="numeric"
                placeholder={f.placeholder}
                aria-invalid={invalid}
                aria-describedby={describedBy}
              />
            )}
            {f.type === "checkbox" && (
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                <input
                  id={id}
                  type="checkbox"
                  name={f.name}
                  value="true"
                  defaultChecked={value === "true"}
                  className="size-5 accent-[var(--ink)]"
                />
                Ya
              </label>
            )}
            {f.type === "rupiah" && (
              <RupiahInput id={id} name={f.name} defaultValue={value} aria-invalid={invalid} aria-describedby={describedBy} />
            )}
            {f.type === "select" && (
              <Select id={id} name={f.name} defaultValue={value || f.options[0]?.value} aria-invalid={invalid}>
                {f.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        );
      })}
      <PillButton type="submit" disabled={pending} className="mt-2 w-full">
        {pending ? "Menyimpan…" : "Simpan"}
      </PillButton>
    </form>
  );
}

function ConfirmForm({
  action,
  hidden,
  text,
  confirmLabel,
  onDone,
  onCancel,
}: {
  action: Action;
  hidden: Record<string, string>;
  text: string;
  confirmLabel: string;
  onDone: (m?: string) => void;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  useDone(state, onDone);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <p className="text-sm text-muted">{text}</p>
      <div className="flex gap-2">
        <PillButton variant="secondary" className="flex-1 bg-bg" onClick={onCancel}>
          Batal
        </PillButton>
        <PillButton type="submit" disabled={pending} className="flex-1">
          {pending ? "Memproses…" : confirmLabel}
        </PillButton>
      </div>
    </form>
  );
}
