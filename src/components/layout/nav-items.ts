import {
  BedDouble,
  LayoutGrid,
  Scissors,
  Settings,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** false = page not built yet (later stages); rendered disabled. */
  ready: boolean;
};

// Super admin menu. Per-role filtering arrives in Tahap 1.
export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutGrid, ready: true },
  { href: "/barber", label: "Barber", icon: Scissors, ready: false },
  { href: "/kost", label: "Kost", icon: BedDouble, ready: false },
  { href: "/keuangan", label: "Keuangan", icon: Wallet, ready: false },
  { href: "/pengaturan", label: "Pengaturan", icon: Settings, ready: false },
];
