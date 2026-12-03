import Link from "next/link";
import { StatusDot } from "@/components/ui/status-dot";
import { cx } from "@/lib/cx";
import { roomTone, type MapRoom } from "@/lib/kost";

const DOT = { ok: "bg-ok", warn: "bg-warn", danger: "bg-danger", neutral: "bg-neutral" } as const;

export function MapLegend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2 px-1 text-muted" aria-label="Keterangan warna">
      <StatusDot tone="ok" label="Terisi" className="text-xs" />
      <StatusDot tone="neutral" label="Kosong" className="text-xs" />
      <StatusDot tone="danger" label="Perbaikan" className="text-xs" />
      <StatusDot tone="warn" label="Tagihan telat" className="text-xs" />
    </div>
  );
}

/** 2D floor plan: highest floor first, 5 rooms per row on every screen size. */
export function RoomMap2D({ rooms }: { rooms: MapRoom[] }) {
  const floors = [...new Set(rooms.map((r) => r.floor))].sort((a, b) => b - a);
  return (
    <div className="flex flex-col gap-5">
      {floors.map((floor) => (
        <section key={floor} aria-labelledby={`lantai-${floor}`} className="flex flex-col gap-2">
          <h2 id={`lantai-${floor}`} className="px-1 text-sm font-semibold">
            Lantai {floor}
          </h2>
          <ul className="grid grid-cols-5 gap-1.5 sm:gap-3">
            {rooms
              .filter((r) => r.floor === floor)
              .map((r) => {
                const s = roomTone(r);
                return (
                  <li key={r.id} className="min-w-0">
                    <Link
                      href={`/kost/kamar/${r.id}`}
                      aria-label={`Kamar ${r.number}, ${s.label}${r.tenantName ? `, ${r.tenantName}` : ""}`}
                      className={cx(
                        "flex min-h-16 flex-col justify-between gap-1 rounded-[14px] p-2 transition-colors sm:min-h-24 sm:rounded-[18px] sm:p-3",
                        s.tone === "warn" ? "bg-accent text-accent-ink" : "bg-bg hover:bg-line",
                        r.status === "perbaikan" && "opacity-80",
                      )}
                    >
                      <span className="flex items-center justify-between gap-1">
                        <span className="truncate text-sm font-bold leading-none sm:text-lg">{r.number}</span>
                        <span aria-hidden className={cx("size-2.5 shrink-0 rounded-full", DOT[s.tone])} />
                      </span>
                      <span className={cx("block truncate text-[11px] leading-tight sm:text-xs", s.tone === "warn" ? "" : "text-muted")}>
                        {r.tenantName ?? (r.status === "perbaikan" ? "Perbaikan" : "Kosong")}
                      </span>
                    </Link>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </div>
  );
}
