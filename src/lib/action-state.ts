import { z } from "zod";

/** Return shape shared by form Server Actions. */
export type ActionState = {
  ok?: boolean;
  message?: string;
  fieldErrors?: Record<string, string | undefined>;
};

/** First error message per field, from a Zod error. */
export function fieldErrorsOf(error: z.ZodError): Record<string, string | undefined> {
  const f = z.flattenError(error).fieldErrors as Record<string, string[] | undefined>;
  return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v?.[0]]));
}

/** Postgres unique violation. */
export function isUniqueViolation(error: { code?: string } | null | undefined) {
  return error?.code === "23505";
}

/** Common field schemas with Indonesian messages. */
export const fields = {
  name: (label = "Nama", max = 80) =>
    z
      .string({ error: `${label} wajib diisi.` })
      .trim()
      .min(1, { error: `${label} wajib diisi.` })
      .max(max, { error: `${label} maksimal ${max} karakter.` }),
  optionalText: (max = 500) =>
    z
      .string()
      .trim()
      .max(max, { error: `Maksimal ${max} karakter.` })
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .optional(),
  /** Rupiah amount from a form field: digits only (dots/spaces allowed as separators). */
  rupiah: (label = "Harga") =>
    z
      .string({ error: `${label} wajib diisi.` })
      .transform((v) => v.replace(/[.\s]/g, ""))
      .pipe(
        z
          .string()
          .min(1, { error: `${label} wajib diisi.` })
          .regex(/^\d+$/, { error: `${label} harus berupa angka.` })
          .transform(Number)
          .pipe(
            z
              .number()
              .positive({ error: `${label} harus lebih dari 0.` })
              .max(9_999_999_999, { error: `${label} terlalu besar.` }),
          ),
      ),
  /** Rupiah amount that may be empty or 0 (e.g. deposit). Empty -> 0. */
  rupiahOrZero: (label = "Jumlah") =>
    z
      .string()
      .transform((v) => v.replace(/[.\s]/g, ""))
      .pipe(
        z
          .string()
          .regex(/^\d*$/, { error: `${label} harus berupa angka.` })
          .transform((v) => (v === "" ? 0 : Number(v)))
          .pipe(z.number().min(0).max(9_999_999_999, { error: `${label} terlalu besar.` })),
      ),
  /** Decimal quantity from a form ("1,5" or "1.5"), max 2 decimals. */
  decimal: (label = "Jumlah", { min = 0, allowZero = false } = {}) =>
    z
      .string({ error: `${label} wajib diisi.` })
      .trim()
      .transform((v) => v.replace(",", "."))
      .pipe(
        z
          .string()
          .regex(/^\d+(\.\d{1,2})?$/, { error: `${label} harus angka, maksimal 2 desimal.` })
          .transform(Number)
          .pipe(
            z
              .number()
              .min(min, { error: `${label} minimal ${min}.` })
              .max(99_999_999, { error: `${label} terlalu besar.` })
              .refine((n) => allowZero || n > 0, { error: `${label} harus lebih dari 0.` }),
          ),
      ),
  /** Integer from a form field. */
  int: (label: string, min: number, max: number) =>
    z
      .string({ error: `${label} wajib diisi.` })
      .trim()
      .regex(/^\d+$/, { error: `${label} harus berupa angka bulat.` })
      .transform(Number)
      .pipe(
        z
          .number()
          .min(min, { error: `${label} minimal ${min}.` })
          .max(max, { error: `${label} maksimal ${max}.` }),
      ),
  /** Checkbox: present = true. */
  checkbox: () => z.preprocess((v) => v === "true" || v === "on", z.boolean()),
  /** "HH:MM" 24-hour time. */
  time: (label: string) =>
    z
      .string({ error: `${label} wajib diisi.` })
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: `${label} harus format JJ:MM.` }),
  uuid: (label = "Data") => z.uuid({ error: `${label} tidak valid.` }),
  bool: () => z.enum(["true", "false"]).transform((v) => v === "true"),
};
