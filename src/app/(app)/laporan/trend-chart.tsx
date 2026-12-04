import { cx } from "@/lib/cx";
import { formatRupiah, formatRupiahShort } from "@/lib/format";
import type { TrendPoint } from "@/lib/report-data";
import { dateLabel, monthLabel, shortMonthLabel } from "@/lib/report-period";

/**
 * Single-color income bars (black), highest bar in lime. Height = value / max of a fixed plot area,
 * so bar heights are proportional to the values. Axis labels thin out when there are many bars.
 */
export function TrendChart({ points, grain }: { points: TrendPoint[]; grain: "day" | "month" }) {
  const max = Math.max(...points.map((p) => p.pemasukan), 1);
  const top = points.reduce((best, p, i) => (p.pemasukan > (points[best]?.pemasukan ?? 0) ? i : best), -1);
  const every = Math.max(1, Math.ceil(points.length / 8));
  const showValues = points.length <= 12;
  const label = (p: TrendPoint) => (grain === "day" ? String(Number(p.period.slice(8))) : shortMonthLabel(p.period.slice(0, 7), true));
  const full = (p: TrendPoint) => (grain === "day" ? dateLabel(p.period) : monthLabel(p.period.slice(0, 7)));

  return (
    <figure>
      <ul className={cx("flex items-end", points.length > 20 ? "gap-0.5 sm:gap-1" : "gap-2 sm:gap-3")} aria-label="Grafik pemasukan">
        {points.map((p, i) => (
          <li key={p.period} aria-label={`${full(p)}: ${formatRupiah(p.pemasukan)}`} className="flex min-w-0 flex-1 flex-col items-center gap-2">
            <div className={cx("relative w-full", showValues ? "h-44 pt-5" : "h-40")}>
              <div className="relative h-full w-full">
                <div
                  className={cx("absolute bottom-0 left-1/2 w-full max-w-10 -translate-x-1/2 rounded-full", i === top ? "bg-accent" : "bg-surface-dark")}
                  style={{ height: `${(p.pemasukan / max) * 100}%`, minHeight: p.pemasukan > 0 ? 3 : 0 }}
                >
                  {showValues && (
                    <span
                      aria-hidden
                      className={cx(
                        "absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] tabular-nums",
                        i === top ? "font-semibold text-ink" : "text-muted",
                      )}
                    >
                      {formatRupiahShort(p.pemasukan).replace("Rp ", "")}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <span aria-hidden className={cx("h-4 text-[10px] text-muted sm:text-xs", i % every !== 0 && "invisible")}>
              {label(p)}
            </span>
          </li>
        ))}
      </ul>
      <figcaption className="mt-2 text-xs text-muted">
        Batang tertinggi berwarna lime{top >= 0 ? `: ${full(points[top])}, ${formatRupiah(points[top].pemasukan)}` : ""}.
      </figcaption>
    </figure>
  );
}
