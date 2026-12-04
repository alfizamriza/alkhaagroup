import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

/** Dark summary panel. Right column on desktop, stacked below content on mobile. */
export function SidePanel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <aside
      className={cx(
        "flex flex-col gap-6 rounded-card bg-surface-dark p-5 text-white",
        className,
      )}
    >
      {children}
    </aside>
  );
}

/** Small stat tile inside the dark panel. Highlighted = lime number. */
export function PanelStat({
  label,
  value,
  highlighted,
}: {
  label: string;
  value: string;
  highlighted?: boolean;
}) {
  return (
    <div
      className={cx(
        "flex flex-col gap-3 rounded-[18px] border border-white/10 bg-white/5 p-4",
      )}
    >
      <span className="text-xs text-white/60">{label}</span>
      <span
        className={cx(
          "whitespace-nowrap text-2xl font-light leading-none tracking-tight tabular-nums sm:text-3xl",
          highlighted ? "text-accent" : "text-white",
        )}
      >
        {value}
      </span>
    </div>
  );
}
