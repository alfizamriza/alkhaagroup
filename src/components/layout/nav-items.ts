import {
  BedDouble,
  ChartColumn,
  LayoutGrid,
  Scissors,
  Settings,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  /** Path prefix that marks the item active and decides access (see canAccess). */
  match: string;
  label: string;
  icon: LucideIcon;
  /** false = page not built yet (later stages); rendered disabled. */
  ready: boolean;
};

// Filtered per role with canAccess() from lib/auth/roles.
export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", match: "/dashboard", label: "Dashboard", icon: LayoutGrid, ready: true },
  { href: "/barber/kasir", match: "/barber", label: "Barber", icon: Scissors, ready: true },
  { href: "/kost", match: "/kost", label: "Kost", icon: BedDouble, ready: true },
  { href: "/laporan", match: "/laporan", label: "Laporan", icon: ChartColumn, ready: true },
  { href: "/pengaturan", match: "/pengaturan", label: "Pengaturan", icon: Settings, ready: true },
];
