import type { ReactNode } from "react";

type PageHeaderProps = {
  title: string;
  /** Primary action, usually a PillButton with a + icon. */
  action?: ReactNode;
  /** 2–3 StatNumber elements. */
  stats?: ReactNode;
  eyebrow?: ReactNode;
};

export function PageHeader({ title, action, stats, eyebrow }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="flex flex-col gap-3">
        {eyebrow}
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-extrabold uppercase tracking-tight sm:text-4xl">
            {title}
          </h1>
          {action}
        </div>
      </div>
      {stats && <div className="flex flex-wrap gap-x-8 gap-y-4">{stats}</div>}
    </header>
  );
}
