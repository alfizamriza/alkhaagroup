import { MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/master/back-link";
import { MasterView } from "@/components/master/master-view";
import { requireRole } from "@/lib/auth/session";
import { TEMPLATE_KINDS } from "@/lib/customer";
import { createClient } from "@/lib/supabase/server";
import { saveTemplate, toggleTemplate } from "./actions";

export const metadata: Metadata = { title: "Template Pesan WhatsApp · Alkhaa Group" };

export default async function TemplatesPage() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const { data, error } = await supabase.from("message_templates").select("id, name, kind, body, is_active").order("name");
  if (error) throw new Error("Gagal memuat template pesan.");
  const kindLabel = (k: string) => TEMPLATE_KINDS.find((x) => x.value === k)?.label ?? k;

  return (
    <MasterView
      back={<BackLink href="/pengaturan" label="Pengaturan" />}
      title="Template Pesan"
      addLabel="Tambah Template"
      itemLabel="Template pesan"
      emptyIcon={<MessageCircle className="size-6" aria-hidden />}
      items={(data ?? []).map((t) => ({
        id: t.id,
        title: t.name,
        subtitle: t.body.length > 120 ? `${t.body.slice(0, 120)}…` : t.body,
        tags: [kindLabel(t.kind)],
        isActive: t.is_active,
        values: { name: t.name, kind: t.kind, body: t.body },
      }))}
      fields={[
        { name: "name", label: "Nama template", type: "text", placeholder: "Contoh: Kangen cukur" },
        { name: "kind", label: "Jenis", type: "select", options: TEMPLATE_KINDS.map((k) => ({ value: k.value, label: k.label })) },
        {
          name: "body",
          label: "Isi pesan",
          type: "textarea",
          hint: "Variabel: {nama}, {hari} (hari sejak terakhir datang), {layanan} (favorit), {barber} (terakhir). Sertakan cara berhenti, misalnya: Balas STOP jika tidak ingin menerima pesan seperti ini.",
        },
      ]}
      filter={{ field: "kind", options: TEMPLATE_KINDS.map((k) => ({ value: k.value, label: k.label })) }}
      saveAction={saveTemplate}
      toggleAction={toggleTemplate}
    />
  );
}
