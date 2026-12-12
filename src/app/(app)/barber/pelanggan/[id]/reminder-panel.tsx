"use client";

import { MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Chip } from "@/components/ui/chip";
import { REMINDER_GAP_DAYS, renderTemplate, TEMPLATE_KINDS, type TemplateVars } from "@/lib/customer";
import { useWaReminder } from "../use-wa-reminder";

type Template = { id: string; name: string; kind: string; body: string };

/** Pick a template, preview the filled message, then open WhatsApp (wa.me) and record the reminder. */
export function ReminderPanel({
  customerId,
  canContact,
  statusLabel,
  waitDays,
  templates,
  vars,
}: {
  customerId: string;
  canContact: boolean;
  statusLabel: string;
  waitDays: number;
  templates: Template[];
  vars: TemplateVars;
}) {
  const router = useRouter();
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? null);
  const { open: openWa, pending, error, fallbackUrl } = useWaReminder();
  const template = templates.find((t) => t.id === templateId);
  const preview = template ? renderTemplate(template.body, vars) : "";
  const blocked = !canContact ? `${statusLabel}. Tombol WhatsApp dinonaktifkan.` : waitDays > 0 ? `Sudah diingatkan kurang dari ${REMINDER_GAP_DAYS} hari lalu. Bisa diingatkan lagi ${waitDays} hari lagi.` : null;

  function open() {
    if (!templateId || blocked) return;
    openWa(customerId, templateId, () => router.refresh());
  }

  const kindLabel = (k: string) => TEMPLATE_KINDS.find((x) => x.value === k)?.label ?? k;
  return (
    <section aria-labelledby="ingatkan" className="flex flex-col gap-4 rounded-card bg-surface-dark p-5 text-white">
      <h2 id="ingatkan" className="flex items-center gap-2 text-base font-semibold">
        <MessageCircle className="size-4" aria-hidden /> Ingatkan via WhatsApp
      </h2>
      {templates.length === 0 ? (
        <p className="text-sm text-white/70">Belum ada template pesan aktif. Minta Super Admin menambahkannya di Pengaturan.</p>
      ) : (
        <>
          <div role="radiogroup" aria-label="Template pesan" className="flex flex-wrap gap-2">
            {templates.map((t) => (
              <Chip
                key={t.id}
                role="radio"
                aria-checked={t.id === templateId}
                aria-pressed={undefined}
                selected={t.id === templateId}
                selectedStyle="accent"
                className={t.id === templateId ? undefined : "bg-white/10 text-white hover:bg-white/15"}
                onClick={() => setTemplateId(t.id)}
              >
                {t.name}
                <span className="text-xs opacity-70">{kindLabel(t.kind)}</span>
              </Chip>
            ))}
          </div>
          <div>
            <p className="mb-1.5 text-xs text-white/60">Pratinjau pesan</p>
            <p className="whitespace-pre-line rounded-[18px] bg-white/10 p-4 text-sm" aria-live="polite">
              {preview}
            </p>
          </div>
        </>
      )}
      {blocked && <p className="rounded-[18px] bg-white/5 p-3 text-sm text-white/80">{blocked}</p>}
      {error && (
        <p role="alert" className="rounded-input bg-white px-3 py-2 text-sm font-medium text-danger">
          {error}
        </p>
      )}
      {fallbackUrl && (
        <a href={fallbackUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-chip bg-white/10 px-4 text-sm font-semibold">
          Pengingat tercatat. Ketuk untuk membuka WhatsApp
        </a>
      )}
      <button
        type="button"
        onClick={open}
        disabled={pending || !!blocked || !templateId}
        className="inline-flex min-h-14 items-center justify-center gap-2 rounded-chip bg-accent px-5 text-base font-semibold text-accent-ink transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <MessageCircle className="size-5" aria-hidden />
        {pending ? "Mencatat…" : "Buka WhatsApp"}
      </button>
      <p className="-mt-2 text-xs text-white/60">Pesan tidak terkirim otomatis. Periksa di WhatsApp lalu tekan kirim. Jeda minimal {REMINDER_GAP_DAYS} hari per pelanggan.</p>
    </section>
  );
}
