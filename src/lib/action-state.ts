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
          .regex(/^\d+$/, { error: `${label} harus berupa angka.` })
          .transform(Number)
          .pipe(
            z
              .number()
              .positive({ error: `${label} harus lebih dari 0.` })
              .max(9_999_999_999, { error: `${label} terlalu besar.` }),
          ),
      ),
  uuid: (label = "Data") => z.uuid({ error: `${label} tidak valid.` }),
  bool: () => z.enum(["true", "false"]).transform((v) => v === "true"),
};
