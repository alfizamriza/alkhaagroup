import { ArrowLeft } from "lucide-react";
import Link from "next/link";

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 w-fit items-center gap-2 rounded-chip bg-surface px-4 text-sm font-medium hover:bg-white/70"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {label}
    </Link>
  );
}
