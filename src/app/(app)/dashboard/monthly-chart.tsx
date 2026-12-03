import { formatRupiah, formatRupiahShort } from "@/lib/format";
import { cx } from "@/lib/cx";

type Point = { month: string; value: number };

/**
 * Single-color bar chart: black bars, current (last) month in lime.
 * Bar height = value / max of a fixed-height plot area, so heights are proportional.
 */
export function MonthlyChart({ data }: { data: Point[] }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <figure>
      <ul className="flex gap-2 sm:gap-3" aria-label="Pemasukan 6 bulan terakhir">
        {data.map((d, i) => {
          const isCurrent = i === data.length - 1;
          const pct = (d.value / max) * 100;
          return (
            <li
              key={d.month}
              aria-label={`${d.month}: ${formatRupiah(d.value)}`}
              className="flex flex-1 flex-col items-center gap-2"
            >
              {/* Plot area: fixed height, top padding leaves room for the value label. */}
              <div className="relative h-40 w-full pt-5">
                <div className="relative h-full w-full">
                  <div
                    className={cx(
                      "absolute bottom-0 left-1/2 w-full max-w-10 -translate-x-1/2 rounded-full",
                      isCurrent ? "bg-accent" : "bg-surface-dark",
                    )}
                    style={{ height: `${pct}%` }}
                  >
                    <span
                      aria-hidden
                      className={cx(
                        "absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] tabular-nums",
                        isCurrent ? "font-semibold text-ink" : "text-muted",
                      )}
                    >
                      {formatRupiahShort(d.value).replace("Rp ", "")}
                    </span>
                  </div>
                </div>
              </div>
              <span className="text-xs text-muted">{d.month}</span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
