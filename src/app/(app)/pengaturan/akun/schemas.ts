import { z } from "zod";
import { ROLES } from "@/lib/auth/roles";

// Shared by the client form (instant feedback) and the Server Actions (authoritative check).

export const passwordSchema = z
  .string()
  .min(8, { error: "Password minimal 8 karakter." })
  .max(72, { error: "Password maksimal 72 karakter." });

export const roleSchema = z.enum(ROLES as [string, ...string[]], { error: "Role tidak valid." });

export const createAccountSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, { error: "Nama minimal 2 karakter." })
    .max(100, { error: "Nama maksimal 100 karakter." }),
  email: z.email({ error: "Format email tidak valid." }),
  role: roleSchema,
  password: passwordSchema,
});

export const userIdSchema = z.uuid({ error: "Akun tidak valid." });
