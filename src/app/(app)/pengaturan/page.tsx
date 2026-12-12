import { ArrowRight, BedDouble, CalendarClock, CreditCard, FileClock, FolderTree, History, Layers, MessageCircle, Package, Receipt, Scissors, Sofa, UserRound, Users, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SectionTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requireRole } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Pengaturan · Alkhaa Group" };

const GROUPS = [
  {
    title: "Umum",
    items: [
      { href: "/pengaturan/akun", label: "Akun", desc: "Pengguna, role, password", icon: Users },
      { href: "/pengaturan/metode-pembayaran", label: "Metode Pembayaran", desc: "Tunai, transfer, QRIS", icon: CreditCard },
      { href: "/pengaturan/kategori-pengeluaran", label: "Kategori Pengeluaran", desc: "Per usaha: kost dan barber", icon: Receipt },
      { href: "/pengaturan/log-aktivitas", label: "Log Aktivitas", desc: "Siapa mengubah apa dan kapan", icon: History },
    ],
  },
  {
    title: "Kost",
    items: [
      { href: "/pengaturan/kamar", label: "Kamar", desc: "Nomor, lantai, harga, fasilitas, foto", icon: BedDouble },
      { href: "/pengaturan/tipe-kamar", label: "Tipe Kamar", desc: "Nama tipe dan harga dasar", icon: Layers },
      { href: "/pengaturan/fasilitas", label: "Fasilitas", desc: "Isi kamar yang bisa dipilih", icon: Sofa },
      { href: "/pengaturan/tagihan-kost", label: "Tagihan Kost", desc: "Jatuh tempo tagihan", icon: FileClock },
    ],
  },
  {
    title: "Barber",
    items: [
      { href: "/pengaturan/layanan", label: "Layanan", desc: "Harga, harga fleksibel, add-on", icon: Scissors },
      { href: "/pengaturan/kategori-layanan", label: "Kategori Layanan", desc: "Kelompok layanan dan urutannya", icon: FolderTree },
      { href: "/pengaturan/tukang-cukur", label: "Tukang Cukur", desc: "Data, foto, bagi hasil", icon: UserRound },
      { href: "/pengaturan/stok", label: "Stok Bahan", desc: "Masuk, keluar, koreksi, stok menipis", icon: Package },
      { href: "/pengaturan/booking", label: "Pengaturan Booking", desc: "Jam buka, slot, batas hari", icon: CalendarClock },
      { href: "/pengaturan/pelanggan", label: "Pelanggan", desc: "Ambang belum balik dan pelanggan setia", icon: UsersRound },
      { href: "/pengaturan/template-pesan", label: "Template Pesan", desc: "Pesan pengingat WhatsApp", icon: MessageCircle },
    ],
  },
];

export default async function SettingsPage() {
  await requireRole("super_admin");
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Pengaturan" />
      {GROUPS.map((g) => (
        <section key={g.title}>
          <SectionTitle>{g.title}</SectionTitle>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {g.items.map(({ href, label, desc, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className="group flex items-center gap-4 rounded-card bg-surface p-5 transition hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-bg group-hover:bg-surface" aria-hidden>
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{label}</span>
                  <span className="block truncate text-sm text-muted group-hover:text-accent-ink/70">{desc}</span>
                </span>
                <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-dark text-white" aria-hidden>
                  <ArrowRight className="size-4" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
