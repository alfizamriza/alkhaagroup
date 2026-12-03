import type { ComponentProps } from "react";
import { cx } from "@/lib/cx";

type CardProps = ComponentProps<"div"> & {
  tone?: "light" | "accent" | "dark";
};

/** Base rounded surface. No shadow, no border. */
export function Card({ tone = "light", className, ...rest }: CardProps) {
  return (
    <div
      className={cx(
        "rounded-card p-5",
        tone === "light" && "bg-surface text-ink",
        tone === "accent" && "bg-accent text-accent-ink",
        tone === "dark" && "bg-surface-dark text-white",
        className,
      )}
      {...rest}
    />
  );
}

/** Section heading: title, optional count line, and tools (filters, actions) on the same row. */
export function SectionTitle({
  children,
  subtitle,
  action,
  inverted,
}: {
  children: React.ReactNode;
  subtitle?: string;
  action?: React.ReactNode;
  inverted?: boolean;
}) {
  return (
    <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="shrink-0">
        <h2 className={cx("text-lg font-semibold leading-tight", inverted ? "text-white" : "text-ink")}>
          {children}
        </h2>
        {subtitle && (
          <p className={cx("text-xs", inverted ? "text-white/60" : "text-muted")}>{subtitle}</p>
        )}
      </div>
      {action}
    </div>
  );
}
