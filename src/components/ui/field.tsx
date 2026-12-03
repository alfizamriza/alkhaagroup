import type { ComponentProps, ReactNode } from "react";
import { cx } from "@/lib/cx";

const control =
  "min-h-12 w-full rounded-input bg-bg px-4 text-sm text-ink placeholder:text-muted outline-none transition focus:bg-surface focus:ring-2 focus:ring-ink aria-invalid:ring-2 aria-invalid:ring-danger disabled:opacity-60";

type FieldProps = {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  children: ReactNode;
};

/** Label + control + hint/error. Error text is linked via aria-describedby on the control. */
export function Field({ label, htmlFor, error, hint, children }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="text-xs text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Input({ className, ...rest }: ComponentProps<"input">) {
  return <input className={cx(control, className)} {...rest} />;
}

export function Select({ className, ...rest }: ComponentProps<"select">) {
  return <select className={cx(control, "appearance-none pr-10", className)} {...rest} />;
}

/** Form-level message (error or success). */
export function FormMessage({ tone, children }: { tone: "error" | "success"; children: ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cx(
        "rounded-input px-4 py-3 text-sm",
        tone === "error" ? "bg-danger/10 text-danger" : "bg-ok/10 text-ink",
      )}
    >
      {children}
    </p>
  );
}
