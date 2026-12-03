import { Hammer } from "lucide-react";
import { EmptyState } from "./empty-state";

/** Placeholder body for pages built in a later stage. */
export function ComingSoon({ stage, description }: { stage: string; description: string }) {
  return (
    <div className="rounded-card bg-surface p-5">
      <EmptyState
        icon={<Hammer className="size-6" aria-hidden />}
        title={`Halaman ini dibuat di ${stage}`}
        description={description}
      />
    </div>
  );
}
