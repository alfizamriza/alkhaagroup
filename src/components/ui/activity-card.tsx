import { ArrowRight, MoreHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import { StatusDot, type StatusTone } from "./status-dot";

type ActivityCardProps = {
  /** Person the activity belongs to (customer, tenant, barber). */
  person: { name: string; detail?: string };
  icon: ReactNode;
  title: string;
  time: string;
  status: { tone: StatusTone; label: string };
  /** The active / most important card gets the lime background. */
  highlighted?: boolean;
  actionLabel?: string;
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/** Vertical activity card: person, big icon + title + time, status pill, round arrow action. */
export function ActivityCard({
  person,
  icon,
  title,
  time,
  status,
  highlighted,
  actionLabel = "Buka detail",
}: ActivityCardProps) {
  const sub = highlighted ? "text-accent-ink/70" : "text-muted";
  return (
    <article
      className={cx(
        "flex flex-col gap-5 rounded-card p-5",
        highlighted ? "bg-accent text-accent-ink" : "bg-surface text-ink",
      )}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={cx(
            "inline-flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
            highlighted ? "bg-surface" : "bg-bg",
          )}
        >
          {initials(person.name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{person.name}</p>
          {person.detail && <p className={cx("truncate text-xs", sub)}>{person.detail}</p>}
        </div>
        <button
          type="button"
          aria-label={`Menu ${title}`}
          title="Menu"
          className={cx(
            "-mr-2 -mt-2 inline-flex size-11 items-center justify-center rounded-full",
            highlighted ? "hover:bg-black/5" : "text-muted hover:bg-bg hover:text-ink",
          )}
        >
          <MoreHorizontal className="size-5" aria-hidden />
        </button>
      </div>

      <div className="flex items-center gap-3">
        <span aria-hidden className="shrink-0">
          {icon}
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-lg font-semibold leading-tight">{title}</h3>
          <p className={cx("text-sm", sub)}>{time}</p>
        </div>
      </div>

      <div className="mt-auto">
        <p className={cx("mb-1.5 text-xs", sub)}>Status</p>
        <div className="flex items-center justify-between gap-2">
          {/* Static pill for now; becomes a status dropdown when bookings are built (Tahap 3). */}
          <span
            className={cx(
              "inline-flex min-h-11 items-center rounded-chip px-4",
              highlighted ? "bg-surface" : "bg-bg",
            )}
          >
            <StatusDot tone={status.tone} label={status.label} className="text-xs font-medium" />
          </span>
          <button
            type="button"
            aria-label={`${actionLabel}: ${title}`}
            title={actionLabel}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-dark text-white hover:bg-black"
          >
            <ArrowRight className="size-4" aria-hidden />
          </button>
        </div>
      </div>
    </article>
  );
}
