"use client";

import { FilePlus2 } from "lucide-react";
import { useState, useTransition } from "react";
import { FormMessage } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { generateInvoices } from "./invoice-actions";

/** Runs generate_rent_invoices(): creates every invoice due up to 7 days ahead. Safe to press again. */
export function GenerateInvoices() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok?: boolean; message?: string } | null>(null);
  return (
    <div className="flex flex-col items-start gap-2">
      <PillButton
        icon={<FilePlus2 className="size-4" aria-hidden />}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setResult(await generateInvoices());
          })
        }
      >
        {pending ? "Membuat tagihan…" : "Buat tagihan jatuh tempo"}
      </PillButton>
      {result?.message && <FormMessage tone={result.ok ? "success" : "error"}>{result.message}</FormMessage>}
    </div>
  );
}
