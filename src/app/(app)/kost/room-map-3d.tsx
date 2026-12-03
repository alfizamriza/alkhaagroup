"use client";

// Lazily loaded from room-map-switch.tsx (next/dynamic, ssr: false): three.js stays out of every other bundle.
import { OrbitControls, RoundedBox } from "@react-three/drei";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Layers } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  Component,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { PillButton } from "@/components/ui/pill-button";
import { StatusDot } from "@/components/ui/status-dot";
import { roomTone, type MapRoom } from "@/lib/kost";

const COLS = 5;
const PITCH_X = 1.5;
const PITCH_Z = 1.7;
const ROOM: [number, number, number] = [1.25, 0.9, 1.35];
const SLAB_H = 0.18;
const FLOOR_H = 1.45; // slab + room + gap, so lower rooms stay visible from the side
const SPLIT_LIFT = 1.6; // extra height per floor when floors are separated
const LIFT_HOVER = 0.08;
const CLICK_SLOP_PX = 6; // a drag longer than this is a rotate/pan, not a tap

type Palette = Record<"ok" | "neutral" | "danger" | "accent" | "warn" | "ink" | "surface", string>;

function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    ok: v("--ok", "#22c55e"),
    neutral: v("--neutral", "#9ca3af"),
    danger: v("--danger", "#ef4444"),
    accent: v("--accent", "#c8f03c"),
    warn: v("--warn", "#f59e0b"),
    ink: v("--ink", "#0f0f0f"),
    surface: v("--surface", "#ffffff"),
  };
}

/** Text drawn on a canvas texture: no font download (drei <Text> would fetch one from a CDN). */
function labelTexture(text: string, color: string, dot: string | null, font: string) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = color;
  g.textAlign = "center";
  g.textBaseline = "middle";
  let size = 76;
  do {
    g.font = `800 ${size}px ${font}`;
    size -= 4;
  } while (g.measureText(text).width > 200 && size > 28);
  g.fillText(text, 128, 68);
  if (dot) {
    g.fillStyle = dot;
    g.beginPath();
    g.arc(226, 26, 16, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

type Layout = {
  floors: { floor: number; rooms: { room: MapRoom; x: number; z: number }[] }[];
  width: number;
  depth: number;
};

/** Position follows floor + sort order from v_room_map (same as 2D): 5 per row, extra rooms add rows. */
function layoutOf(rooms: MapRoom[]): Layout {
  const floorNums = [...new Set(rooms.map((r) => r.floor))].sort((a, b) => a - b);
  const perFloor = floorNums.map((f) => rooms.filter((r) => r.floor === f));
  const cols = Math.min(COLS, Math.max(...perFloor.map((p) => p.length)));
  const rows = Math.max(...perFloor.map((p) => Math.ceil(p.length / COLS)));
  return {
    floors: floorNums.map((floor, fi) => ({
      floor,
      rooms: perFloor[fi].map((room, i) => ({
        room,
        x: ((i % COLS) - (cols - 1) / 2) * PITCH_X,
        z: (Math.floor(i / COLS) - (rows - 1) / 2) * PITCH_Z,
      })),
    })),
    width: cols * PITCH_X,
    depth: rows * PITCH_Z,
  };
}

function subscribeVisibility(cb: () => void) {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
}

class WebGLGuard extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function RoomMap3D({ rooms, onUnsupported }: { rooms: MapRoom[]; onUnsupported: () => void }) {
  const router = useRouter();
  const layout = useMemo(() => layoutOf(rooms), [rooms]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [split, setSplit] = useState(false);
  const hidden = useSyncExternalStore(subscribeVisibility, () => document.hidden, () => false);
  const down = useRef<{ x: number; y: number } | null>(null);
  const selected = rooms.find((r) => r.id === selectedId) ?? null;

  const select = (room: MapRoom) => {
    // First tap highlights, a second tap on the same room opens its detail page.
    if (room.id === selectedId) router.push(`/kost/kamar/${room.id}`);
    else setSelectedId(room.id);
  };

  return (
    <div
      className="relative h-[60vh] max-h-[640px] min-h-80 overflow-hidden rounded-[18px] bg-bg"
      onPointerDown={(e) => {
        down.current = { x: e.clientX, y: e.clientY };
      }}
    >
      <div aria-hidden className="absolute inset-0">
        <WebGLGuard onError={onUnsupported}>
          <Canvas
            frameloop={hidden ? "never" : "demand"}
            dpr={[1, 2]}
            camera={{ fov: 40, near: 0.1, far: 200 }}
            gl={{ antialias: true, powerPreference: "low-power" }}
            onCreated={({ gl }) => {
              gl.domElement.addEventListener(
                "webglcontextlost",
                (e) => {
                  e.preventDefault();
                  onUnsupported();
                },
                { once: true },
              );
            }}
            onPointerMissed={(e) => {
              const d = down.current;
              if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) <= CLICK_SLOP_PX) setSelectedId(null);
            }}
          >
            <Scene layout={layout} split={split} selectedId={selectedId} onSelect={select} />
          </Canvas>
        </WebGLGuard>
      </div>

      {layout.floors.length > 1 && (
        <div className="absolute right-3 top-3">
          <PillButton
            variant={split ? "accent" : "secondary"}
            aria-pressed={split}
            icon={<Layers className="size-4" aria-hidden />}
            onClick={() => setSplit((s) => !s)}
          >
            Pisahkan lantai
          </PillButton>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex sm:justify-start">
        {selected ? (
          <div className="pointer-events-auto flex w-full items-center justify-between gap-3 rounded-[18px] bg-surface p-4 sm:w-96">
            <div className="min-w-0">
              <p className="font-semibold">
                Kamar {selected.number} <span className="text-xs font-normal text-muted">· Lantai {selected.floor}</span>
              </p>
              <StatusDot tone={roomTone(selected).tone} label={roomTone(selected).label} className="text-xs" />
              <p className="truncate text-sm text-muted">{selected.tenantName ?? "Belum berpenghuni"}</p>
            </div>
            <PillButton href={`/kost/kamar/${selected.id}`} className="shrink-0">
              Buka detail
            </PillButton>
          </div>
        ) : (
          <p className="rounded-chip bg-surface/90 px-3 py-2 text-xs text-muted">
            Seret untuk memutar, cubit atau gulir untuk zoom. Ketuk kamar untuk detail.
          </p>
        )}
      </div>
    </div>
  );
}

function Scene({
  layout,
  split,
  selectedId,
  onSelect,
}: {
  layout: Layout;
  split: boolean;
  selectedId: string | null;
  onSelect: (r: MapRoom) => void;
}) {
  const palette = useMemo(() => readPalette(), []);
  const font = useMemo(() => getComputedStyle(document.body).fontFamily || "sans-serif", []);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, size, invalidate } = useThree();
  const nFloors = layout.floors.length;
  const height = nFloors * FLOOR_H + (nFloors - 1) * SPLIT_LIFT;
  // Portrait (phone): look a little lower so the building sits higher, clear of the info card at the bottom.
  // Fixed at mount (like fitDistance) so a resize, e.g. the phone URL bar, never resets the camera.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const focusY = useMemo(() => nFloors * FLOOR_H * (size.width < size.height ? 0.2 : 0.45), []);
  const fitDistance = useMemo(() => {
    const persp = camera as THREE.PerspectiveCamera;
    const vfov = THREE.MathUtils.degToRad(persp.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (size.width / size.height));
    const spanW = Math.hypot(layout.width + 1.6, layout.depth) * 0.85 + 1; // + floor labels on the left
    return Math.max(spanW / 2 / Math.tan(hfov / 2), (height + 1) / 2 / Math.tan(vfov / 2)) * 1.1;
    // Fit once for the initial viewport; later zoom is the user's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const dir = new THREE.Vector3(0.5, 0.5, 1).normalize();
    camera.position.copy(dir.multiplyScalar(fitDistance)).add(new THREE.Vector3(0, focusY, 0));
    camera.lookAt(0, focusY, 0);
    invalidate();
  }, [camera, fitDistance, focusY, invalidate]);

  useEffect(() => {
    document.body.style.cursor = hoverId ? "pointer" : "";
    return () => {
      document.body.style.cursor = "";
    };
  }, [hoverId]);

  // Keep panning near the building: clamp the target and move the camera by the same amount.
  const bounds = useMemo(
    () => ({
      min: new THREE.Vector3(-layout.width / 2, 0, -layout.depth / 2),
      max: new THREE.Vector3(layout.width / 2, height, layout.depth / 2),
    }),
    [layout, height],
  );
  const clampPan = () => {
    const c = controls.current;
    if (!c) return;
    const before = c.target.clone();
    c.target.clamp(bounds.min, bounds.max);
    camera.position.add(c.target.clone().sub(before));
  };

  return (
    <>
      <ambientLight intensity={1.6} />
      <directionalLight position={[6, 12, 8]} intensity={1.8} />
      <directionalLight position={[-6, 4, -4]} intensity={0.5} />
      <OrbitControls
        ref={controls}
        makeDefault
        target={[0, focusY, 0]}
        enableDamping
        dampingFactor={0.12}
        minPolarAngle={THREE.MathUtils.degToRad(15)}
        maxPolarAngle={THREE.MathUtils.degToRad(80)}
        minDistance={4}
        maxDistance={fitDistance * 1.8}
        rotateSpeed={0.7}
        onChange={clampPan}
      />
      {layout.floors.map((f, fi) => (
        <Floor key={f.floor} index={fi} split={split} width={layout.width} depth={layout.depth} label={`Lt ${f.floor}`} palette={palette} font={font}>
          {f.rooms.map(({ room, x, z }) => (
            <Room
              key={room.id}
              room={room}
              x={x}
              z={z}
              palette={palette}
              font={font}
              selected={room.id === selectedId}
              hovered={room.id === hoverId}
              onHover={(on) => setHoverId((h) => (on ? room.id : h === room.id ? null : h))}
              onSelect={onSelect}
            />
          ))}
        </Floor>
      ))}
    </>
  );
}

function Floor({
  index,
  split,
  width,
  depth,
  label,
  palette,
  font,
  children,
}: {
  index: number;
  split: boolean;
  width: number;
  depth: number;
  label: string;
  palette: Palette;
  font: string;
  children: ReactNode;
}) {
  const group = useRef<THREE.Group>(null);
  const target = index * FLOOR_H + (split ? index * SPLIT_LIFT : 0);
  const invalidate = useThree((s) => s.invalidate);
  const tex = useMemo(() => labelTexture(label, palette.ink, null, font), [label, palette, font]);
  useEffect(() => () => tex.dispose(), [tex]);
  useEffect(() => invalidate(), [split, invalidate]);

  // Smooth lift; keeps requesting frames only until it settles (frameloop "demand").
  useFrame((state, delta) => {
    const g = group.current;
    if (!g) return;
    const diff = target - g.position.y;
    if (Math.abs(diff) < 0.001) {
      g.position.y = target;
      return;
    }
    // In "demand" mode the first frame after idling carries a huge delta; cap it so the lift animates.
    g.position.y += diff * Math.min(1, Math.min(delta, 1 / 30) * 7);
    state.invalidate();
  });

  return (
    <group ref={group} position={[0, index * FLOOR_H, 0]}>
      <RoundedBox args={[width + 0.5, SLAB_H, depth + 0.5]} radius={0.08} smoothness={2} position={[0, SLAB_H / 2, 0]} raycast={() => null}>
        <meshStandardMaterial color={palette.surface} roughness={0.9} />
      </RoundedBox>
      <mesh position={[-width / 2 - 0.75, 0.42, depth / 2 - 0.2]} raycast={() => null}>
        <planeGeometry args={[0.9, 0.45]} />
        <meshBasicMaterial map={tex} transparent toneMapped={false} />
      </mesh>
      {children}
    </group>
  );
}

function Room({
  room,
  x,
  z,
  palette,
  font,
  selected,
  hovered,
  onHover,
  onSelect,
}: {
  room: MapRoom;
  x: number;
  z: number;
  palette: Palette;
  font: string;
  selected: boolean;
  hovered: boolean;
  onHover: (on: boolean) => void;
  onSelect: (r: MapRoom) => void;
}) {
  const tone = roomTone(room).tone;
  const color = tone === "warn" ? palette.accent : palette[tone];
  const textColor = tone === "warn" ? palette.ink : "#ffffff";
  const tex = useMemo(
    () => labelTexture(room.number, textColor, tone === "warn" ? palette.warn : null, font),
    [room.number, textColor, tone, palette, font],
  );
  useEffect(() => () => tex.dispose(), [tex]);
  const lift = hovered || selected ? LIFT_HOVER : 0;

  return (
    <group position={[x, SLAB_H + ROOM[1] / 2 + lift, z]}>
      <RoundedBox
        args={ROOM}
        radius={0.12}
        smoothness={3}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          onHover(true);
        }}
        onPointerOut={() => onHover(false)}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          if (e.delta > CLICK_SLOP_PX) return;
          onSelect(room);
        }}
      >
        <meshStandardMaterial
          color={color}
          roughness={0.75}
          emissive={hovered && !selected ? palette.accent : "#000000"}
          emissiveIntensity={hovered && !selected ? 0.12 : 0}
          transparent={room.status === "perbaikan"}
          opacity={room.status === "perbaikan" ? 0.85 : 1}
        />
      </RoundedBox>
      {selected && (
        // Lime outline: a slightly larger back-face shell.
        <RoundedBox args={ROOM} radius={0.12} smoothness={3} scale={1.09} raycast={() => null}>
          <meshBasicMaterial color={palette.accent} side={THREE.BackSide} />
        </RoundedBox>
      )}
      <mesh position={[0, ROOM[1] / 2 + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <planeGeometry args={[1.1, 0.55]} />
        <meshBasicMaterial map={tex} transparent toneMapped={false} />
      </mesh>
      {/* Same number on the front face: readable when the floor above covers the top. */}
      <mesh position={[0, 0.05, ROOM[2] / 2 + 0.002]} raycast={() => null}>
        <planeGeometry args={[1.0, 0.5]} />
        <meshBasicMaterial map={tex} transparent toneMapped={false} />
      </mesh>
    </group>
  );
}

