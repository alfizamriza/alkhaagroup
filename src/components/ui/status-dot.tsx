import { cx } from "@/lib/cx";

export type StatusTone = "ok" | "warn" | "danger" | "neutral";

const dotClass: Record<StatusTone, string> = {
  ok: "bg-ok",
  warn: "bg-warn",
  danger: "bg-danger",
  neutral: "bg-neutral",
};

type StatusDotProps = {
  tone: StatusTone;
  /** Always pair color with text. */
  label: string;
  className?: string;
};

export function StatusDot({ tone, label, className }: StatusDotProps) {
  return (
    <span className={cx("inline-flex items-center gap-2 text-sm", className)}>
      <span aria-hidden className={cx("size-2 shrink-0 rounded-full", dotClass[tone])} />
      {label}
    </span>
  );
}
