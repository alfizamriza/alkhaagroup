"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { PillButton } from "@/components/ui/pill-button";
import { CustomerForm } from "./customer-form";

export function AddCustomerButton() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <PillButton icon={<Plus className="size-4" aria-hidden />} onClick={() => setOpen(true)}>
        Tambah pelanggan
      </PillButton>
      <Dialog open={open} onClose={() => setOpen(false)} title="Tambah pelanggan">
        <CustomerForm
          onDone={(c) => {
            setOpen(false);
            router.push(`/barber/pelanggan/${c.id}`);
          }}
        />
      </Dialog>
    </>
  );
}
