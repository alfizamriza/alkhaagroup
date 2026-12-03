import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

export function EmptyState({
  icon,
  title,
  description,
  inverted,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  inverted?: boolean;
}) {
  return (
    <div
      className={cx(
        "flex flex-col items-center gap-2 rounded-[18px] px-4 py-6 text-center",
        inverted ? "bg-white/5 text-white" : "bg-bg text-ink",
      )}
    >
      {icon && <span className={inverted ? "text-white/50" : "text-muted"}>{icon}</span>}
      <p className="text-sm font-semibold">{title}</p>
      {description && (
        <p className={cx("text-xs", inverted ? "text-white/60" : "text-muted")}>{description}</p>
      )}
    </div>
  );
}
