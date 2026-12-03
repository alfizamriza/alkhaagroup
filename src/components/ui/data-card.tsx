import { MoreHorizontal } from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import { Tag } from "./chip";
import { StatusDot, type StatusTone } from "./status-dot";

type DataCardProps = {
  title: string;
  subtitle?: string;
  /** Public image URL. Falls back to initials. */
  imageUrl?: string;
  /** Shown instead of a photo, e.g. room number. */
  badge?: string;
  tags?: string[];
  status?: { tone: StatusTone; label: string };
  meta?: string;
  /** Top-right menu. Omit for the default "..." button, pass null to hide it. */
  menu?: ReactNode | null;
  /** Actions under the card content. */
  footer?: ReactNode;
  className?: string;
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/** Card for barbers, rooms, tenants, services. */
export function DataCard({
  title,
  subtitle,
  imageUrl,
  badge,
  tags,
  status,
  meta,
  menu,
  footer,
  className,
}: DataCardProps) {
  return (
    <article className={cx("relative flex flex-col rounded-card bg-surface p-5", className)}>
      {menu === undefined ? (
      <button
        type="button"
        aria-label={`Menu ${title}`}
        title="Menu"
        className="absolute right-3 top-3 inline-flex size-11 items-center justify-center rounded-full text-muted hover:bg-bg hover:text-ink"
      >
        <MoreHorizontal className="size-5" aria-hidden />
      </button>
      ) : (
        menu && <div className="absolute right-3 top-3">{menu}</div>
      )}

      <div className="mb-4 flex size-16 items-center justify-center overflow-hidden rounded-full bg-bg text-lg font-semibold">
        {imageUrl ? (
          <Image src={imageUrl} alt="" width={64} height={64} className="size-full object-cover" />
        ) : (
          <span aria-hidden>{badge ?? initials(title)}</span>
        )}
      </div>

      <h3 className="pr-8 text-base font-semibold leading-tight">{title}</h3>
      {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}

      {tags && tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {tags.map((t) => (
            <Tag key={t}>{t}</Tag>
          ))}
        </div>
      )}

      {(status || meta) && (
        <div className="mt-auto flex items-center justify-between gap-2 pt-4">
          {status ? <StatusDot tone={status.tone} label={status.label} /> : <span />}
          {meta && <span className="text-sm font-semibold tabular-nums">{meta}</span>}
        </div>
      )}

      {footer && <div className="mt-4 flex flex-wrap gap-2">{footer}</div>}
    </article>
  );
}
