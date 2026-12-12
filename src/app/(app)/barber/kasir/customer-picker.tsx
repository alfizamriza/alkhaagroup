"use client";

import { UserPlus, UserRound, X } from "lucide-react";
import { useRef, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { formatPhone, normalizePhone } from "@/lib/customer";
import { searchCustomers, type CustomerPick } from "../pelanggan/actions";
import { CustomerForm } from "../pelanggan/customer-form";

/**
 * Customer field of the kasir cart: search a saved customer by name or number, add a new one quickly
 * (name + number + consent), or just type a name as before (customer_name only, no CRM record).
 */
export function CustomerPicker({
  value,
  name,
  onPick,
  onName,
  suggestion,
}: {
  value: CustomerPick | null;
  name: string;
  onPick: (c: CustomerPick | null) => void;
  onName: (name: string) => void;
  /** Prefill for "add new" (e.g. the booking's name and number). */
  suggestion?: { name: string; phone: string | null } | null;
}) {
  const [results, setResults] = useState<CustomerPick[]>([]);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  function type(v: string) {
    onName(v);
    if (timer.current) clearTimeout(timer.current);
    const q = v.trim();
    if (q.length < 2) {
      seq.current++;
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    timer.current = setTimeout(async () => {
      const mine = ++seq.current;
      const found = await searchCustomers(q);
      if (mine !== seq.current) return; // an older request answered late
      setResults(found);
      setSearching(false);
    }, 250);
  }

  function pick(c: CustomerPick) {
    seq.current++;
    setResults([]);
    onPick(c);
  }

  if (value) {
    return (
      <div className="flex flex-col gap-1.5 text-sm">
        <span className="font-semibold">Pelanggan</span>
        <div className="flex items-center gap-3 rounded-input bg-white/10 p-2 pl-3">
          <UserRound className="size-5 shrink-0 text-accent" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{value.name}</span>
            <span className="text-xs tabular-nums text-white/60">{formatPhone(value.phone)}</span>
          </span>
          <button
            type="button"
            onClick={() => onPick(null)}
            aria-label={`Lepas pelanggan ${value.name}`}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-white/10"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      </div>
    );
  }

  const typed = name.trim();
  const typedPhone = normalizePhone(typed);
  const defaults = typedPhone
    ? { phone: typed }
    : typed
      ? { name: typed, phone: suggestion?.name === typed ? (suggestion?.phone ? formatPhone(suggestion.phone) : "") : "" }
      : suggestion
        ? { name: suggestion.name, phone: suggestion.phone ? formatPhone(suggestion.phone) : "" }
        : undefined;
  const listId = "kasir-pelanggan-hasil";
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <label htmlFor="kasir-pelanggan" className="font-semibold">
        Pelanggan (opsional)
      </label>
      <input
        id="kasir-pelanggan"
        value={name}
        onChange={(e) => type(e.target.value)}
        maxLength={80}
        autoComplete="off"
        placeholder="Ketik nama atau nomor WhatsApp"
        role="combobox"
        aria-expanded={results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        className="min-h-11 rounded-input bg-white px-4 text-ink outline-none placeholder:text-muted focus:ring-2 focus:ring-accent"
      />
      {(results.length > 0 || (searching && typed.length >= 2)) && (
        <ul id={listId} role="listbox" aria-label="Pelanggan tersimpan" className="flex flex-col gap-1 rounded-[18px] bg-white/5 p-1">
          {searching && results.length === 0 && <li className="px-3 py-2 text-xs text-white/60">Mencari…</li>}
          {results.map((c) => (
            <li key={c.id} role="option" aria-selected={false}>
              <button type="button" onClick={() => pick(c)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-[14px] px-3 text-left hover:bg-white/10">
                <span className="min-w-0 truncate font-medium">{c.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-white/60">{formatPhone(c.phone)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={() => setAdding(true)}
        className="inline-flex min-h-11 items-center gap-2 self-start rounded-chip bg-white/10 px-4 text-xs font-semibold hover:bg-white/15"
      >
        <UserPlus className="size-4" aria-hidden />
        {suggestion && !typed ? `Simpan ${suggestion.name} sebagai pelanggan` : "Tambah pelanggan baru"}
      </button>
      <p className="text-xs text-white/60">Pilih pelanggan tersimpan agar kunjungannya tercatat. Nama saja juga boleh.</p>
      <Dialog open={adding} onClose={() => setAdding(false)} title="Tambah pelanggan baru" description="Tanyakan nomor WhatsApp dan persetujuan pelanggan.">
        <CustomerForm
          quick
          defaults={defaults}
          onDone={(c) => {
            setAdding(false);
            pick(c);
          }}
        />
      </Dialog>
    </div>
  );
}
