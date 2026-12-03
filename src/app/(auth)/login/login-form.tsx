"use client";

import { LogIn } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { login, type LoginState } from "./actions";

const REASON: Record<string, string> = {
  nonaktif: "Akun Anda dinonaktifkan. Hubungi Super Admin.",
  "tanpa-profil": "Akun belum memiliki profil. Hubungi Super Admin.",
};

export function LoginForm() {
  const params = useSearchParams();
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  const reason = REASON[params.get("error") ?? ""];
  const error = state.error ?? (state.fieldErrors ? undefined : reason);

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={params.get("next") ?? ""} />
      {error && <FormMessage tone="error">{error}</FormMessage>}

      <Field label="Email" htmlFor="email" error={state.fieldErrors?.email}>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          defaultValue={state.email}
          aria-invalid={state.fieldErrors?.email ? true : undefined}
          aria-describedby={state.fieldErrors?.email ? "email-error" : undefined}
        />
      </Field>

      <Field label="Password" htmlFor="password" error={state.fieldErrors?.password}>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={state.fieldErrors?.password ? true : undefined}
          aria-describedby={state.fieldErrors?.password ? "password-error" : undefined}
        />
      </Field>

      <PillButton
        type="submit"
        disabled={pending}
        className="mt-2 min-h-12 w-full"
        icon={<LogIn className="size-4" aria-hidden />}
      >
        {pending ? "Memproses…" : "Masuk"}
      </PillButton>
    </form>
  );
}
