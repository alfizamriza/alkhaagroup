"use client";

import { AlertTriangle } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { FormMessage } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import type { ActionState } from "@/lib/action-state";
import { REASON_MAX, REASON_MIN } from "@/lib/correction";
import { cx } from "@/lib/cx";

/** Required reason for a correction (stored in `corrections`). */
export function ReasonField({ id = "c-reason", error, defaultValue }: { id?: string; error?: string; defaultValue?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        Alasan koreksi (wajib)
      </label>
      <textarea
        id={id}
        name="reason"
        rows={3}
        maxLength={REASON_MAX}
        defaultValue={defaultValue}
        placeholder="Contoh: salah input jumlah, seharusnya 1"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : `${id}-hint`}
        className="w-full rounded-input bg-bg px-4 py-3 text-sm text-ink outline-none placeholder:text-muted focus:bg-surface focus:ring-2 focus:ring-ink aria-invalid:ring-2 aria-invalid:ring-danger"
      />
      {error ? (
        <p id={`${id}-error`} className="text-xs text-danger">
          {error}
        </p>
      ) : (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {REASON_MIN}–{REASON_MAX} karakter. Tersimpan bersama data sebelum dan sesudah, dan tampil di laporan.
        </p>
      )}
    </div>
  );
}

/** Warning box (past month, catalog price, etc.). */
export function CorrectionWarning({ children }: { children: ReactNode }) {
  return (
    <p role="note" className="flex gap-2 rounded-input bg-warn/15 px-4 py-3 text-sm text-ink">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/**
 * Confirm step of a correction: summary, warnings, reason, submit.
 * `onConfirm` calls a server action from lib/correction-actions.
 */
export function CorrectionConfirm({
  summary,
  warnings = [],
  confirmLabel,
  danger = false,
  onConfirm,
  onDone,
}: {
  summary?: ReactNode;
  warnings?: (string | null | undefined)[];
  confirmLabel: string;
  danger?: boolean;
  onConfirm: (reason: string) => Promise<ActionState>;
  onDone: (message?: string) => void;
}) {
  const [state, setState] = useState<ActionState>({});
  const [pending, startTransition] = useTransition();

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const reason = String(new FormData(e.currentTarget).get("reason") ?? "");
        startTransition(async () => {
          const res = await onConfirm(reason);
          if (res.ok) onDone(res.message);
          else setState(res);
        });
      }}
    >
      {summary}
      {warnings.filter(Boolean).map((w) => (
        <CorrectionWarning key={w!}>{w}</CorrectionWarning>
      ))}
      {state.message && <FormMessage tone="error">{state.message}</FormMessage>}
      <ReasonField error={state.fieldErrors?.reason} />
      <PillButton type="submit" disabled={pending} className={cx("w-full", danger && "bg-danger hover:bg-danger/90")}>
        {pending ? "Menyimpan…" : confirmLabel}
      </PillButton>
    </form>
  );
}
