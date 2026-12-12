"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, fields, isUniqueViolation, type ActionState } from "@/lib/action-state";
import { requireRole } from "@/lib/auth/session";
import { TEMPLATE_KINDS } from "@/lib/customer";
import { setActiveRow } from "@/lib/master-actions";
import { createClient } from "@/lib/supabase/server";

// WhatsApp message templates. Writing is Super Admin only (RLS super_admin_all); kasir only reads them.
const PATH = "/pengaturan/template-pesan";
const KNOWN = new Set(["nama", "hari", "layanan", "barber"]);

const schema = z.object({
  id: fields.uuid().optional(),
  name: fields.name("Nama template", 60),
  kind: z.enum(TEMPLATE_KINDS.map((k) => k.value) as [string, ...string[]], { error: "Pilih jenis template." }),
  body: z
    .string({ error: "Isi pesan wajib diisi." })
    .trim()
    .min(1, { error: "Isi pesan wajib diisi." })
    .max(1000, { error: "Isi pesan maksimal 1000 karakter." })
    .superRefine((v, ctx) => {
      const unknown = [...v.matchAll(/\{([^{}\s]+)\}/g)].map((m) => m[1]).filter((k) => !KNOWN.has(k));
      if (unknown.length) {
        ctx.addIssue({ code: "custom", message: `Variabel tidak dikenal: {${unknown[0]}}. Pakai {nama}, {hari}, {layanan}, {barber}.` });
      }
    }),
});

export async function saveTemplate(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("super_admin");
  const parsed = schema.safeParse({ id: fd.get("id") || undefined, name: fd.get("name"), kind: fd.get("kind"), body: fd.get("body") });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error) };
  const { id, ...row } = parsed.data;
  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("message_templates").update(row).eq("id", id)
    : await supabase.from("message_templates").insert(row);
  if (isUniqueViolation(error)) return { fieldErrors: { name: "Nama sudah dipakai." } };
  if (error) return { message: "Gagal menyimpan template." };
  revalidatePath(PATH);
  return { ok: true, message: id ? "Template diperbarui." : "Template ditambahkan." };
}

export async function toggleTemplate(_p: ActionState, fd: FormData) {
  return setActiveRow("message_templates", fd, PATH, "template");
}
