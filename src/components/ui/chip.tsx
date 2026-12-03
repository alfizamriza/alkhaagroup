import type { ComponentProps, ReactNode } from "react";
import { cx } from "@/lib/cx";
import type { StatusTone } from "./status-dot";

const dotClass: Record<StatusTone, string> = {
  ok: "bg-ok",
  warn: "bg-warn",
  danger: "bg-danger",
  neutral: "bg-neutral",
};

type ChipProps = ComponentProps<"button"> & {
  selected?: boolean;
  /** "dark" = black when selected, "accent" = lime when selected. */
  selectedStyle?: "dark" | "accent";
  /** Optional status dot before the label. */
  tone?: StatusTone;
};

export function Chip({
  selected,
  selectedStyle = "dark",
  tone,
  className,
  children,
  ...rest
}: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cx(
        "inline-flex min-h-11 items-center gap-2 rounded-chip px-4 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
        selected
          ? selectedStyle === "accent"
            ? "bg-accent text-accent-ink"
            : "bg-surface-dark text-white"
          : "bg-surface text-ink hover:bg-white/70",
        className,
      )}
      {...rest}
    >
      {tone && <span aria-hidden className={cx("size-2 rounded-full", dotClass[tone])} />}
      {children}
    </button>
  );
}

/** Small static label chip (category, type). */
export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-chip border border-black/10 px-2.5 py-1 text-xs font-medium text-ink",
        className,
      )}
    >
      {children}
    </span>
  );
}
