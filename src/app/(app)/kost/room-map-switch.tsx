"use client";

import { Box, LayoutGrid } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { FormMessage } from "@/components/ui/field";
import { cx } from "@/lib/cx";
import { roomTone, type MapRoom } from "@/lib/kost";

// three.js + react-three-fiber live only in this lazily loaded chunk, fetched when 3D is chosen.
const RoomMap3D = dynamic(() => import("./room-map-3d"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[60vh] min-h-80 items-center justify-center rounded-[18px] bg-bg text-sm text-muted" role="status">
      Memuat tampilan 3D…
    </div>
  ),
});

const NO_3D = "Perangkat ini tidak mendukung tampilan 3D. Denah 2D ditampilkan.";

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** 2D (default, server-rendered `map2d`) or 3D view of the same rooms. */
export function RoomMapSwitch({ rooms, map2d }: { rooms: MapRoom[]; map2d: ReactNode }) {
  const [view, setView] = useState<"2d" | "3d">("2d");
  const [notice, setNotice] = useState<string | null>(null);

  const choose = (v: "2d" | "3d") => {
    if (v === "3d" && !hasWebGL()) {
      setNotice(NO_3D);
      return;
    }
    setNotice(null);
    setView(v);
  };
  const btn = (v: "2d" | "3d", label: string, icon: ReactNode) => (
    <button
      type="button"
      aria-pressed={view === v}
      onClick={() => choose(v)}
      className={cx(
        "inline-flex min-h-11 items-center gap-2 rounded-chip px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
        view === v ? "bg-surface-dark text-white" : "text-ink hover:bg-line",
      )}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Tampilan denah" className="flex w-fit gap-1 rounded-chip bg-bg p-1">
        {btn("2d", "2D", <LayoutGrid className="size-4" aria-hidden />)}
        {btn("3d", "3D", <Box className="size-4" aria-hidden />)}
      </div>
      {notice && <FormMessage tone="error">{notice}</FormMessage>}
      {view === "2d" ? (
        map2d
      ) : (
        <>
          <RoomMap3D
            rooms={rooms}
            onUnsupported={() => {
              setView("2d");
              setNotice(NO_3D);
            }}
          />
          {/* The canvas is aria-hidden; screen readers get the same rooms as a text list. */}
          <ul className="sr-only" aria-label="Daftar kamar">
            {rooms.map((r) => (
              <li key={r.id}>
                <Link href={`/kost/kamar/${r.id}`}>
                  Kamar {r.number}, lantai {r.floor}, {roomTone(r).label}
                  {r.tenantName ? `, ${r.tenantName}` : ""}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
