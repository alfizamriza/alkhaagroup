import { cx } from "@/lib/cx";
import type { StatusTone } from "./status-dot";

const dotClass: Record<StatusTone, string> = {
  ok: "bg-ok",
  warn: "bg-warn",
  danger: "bg-danger",
  neutral: "bg-neutral",
};

type StatNumberProps = {
  value: string;
  label: string;
  tone?: StatusTone;
  size?: "md" | "lg";
  /** Use on dark surfaces. */
  inverted?: boolean;
  className?: string;
};

/** Big, light-weight number with a status dot beside it and a small label below. */
export function StatNumber({
  value,
  label,
  tone,
  size = "lg",
  inverted,
  className,
}: StatNumberProps) {
  return (
    <div className={cx("flex flex-col gap-1", className)}>
      <span className="flex items-start gap-1.5">
        <span
          className={cx(
            "font-light leading-none tracking-tight tabular-nums",
            size === "lg" ? "text-3xl sm:text-[2.5rem]" : "text-xl",
            inverted ? "text-white" : "text-ink",
          )}
        >
          {value}
        </span>
        {tone && (
          <span aria-hidden className={cx("mt-1 size-2 shrink-0 rounded-full", dotClass[tone])} />
        )}
      </span>
      <span className={cx("text-xs", inverted ? "text-white/60" : "text-muted")}>{label}</span>
    </div>
  );
}
