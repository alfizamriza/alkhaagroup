"use client";

import { UserPlus } from "lucide-react";
import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { PillButton } from "@/components/ui/pill-button";
import { TenantForm } from "./tenant-form";

export function AddTenant({ roomId, roomNumber, today }: { roomId: string; roomNumber: string; today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PillButton icon={<UserPlus className="size-4" aria-hidden />} onClick={() => setOpen(true)} className="w-full sm:w-fit">
        Tambah penghuni
      </PillButton>
      <Dialog open={open} onClose={() => setOpen(false)} title={`Penghuni baru, kamar ${roomNumber}`}>
        {open && (
          <TenantForm
            roomId={roomId}
            today={today}
            onDone={() => setOpen(false)}
          />
        )}
      </Dialog>
    </>
  );
}
