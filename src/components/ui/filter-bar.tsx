"use client";

import { Search, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { Chip } from "./chip";
import type { StatusTone } from "./status-dot";

type FilterOption = { value: string; label: string; tone?: StatusTone };

type FilterBarProps = {
  options: FilterOption[];
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Accessible group label, e.g. "Filter tagihan". */
  label: string;
};

export function FilterBar({ options, defaultValue, onChange, label }: FilterBarProps) {
  const [value, setValue] = useState(defaultValue ?? options[0]?.value);

  return (
    <div role="group" aria-label={label} className="flex min-w-0 gap-2 overflow-x-auto pb-1">
      <Chip aria-label="Cari" title="Cari" className="px-0 size-11 justify-center">
        <Search className="size-4" aria-hidden />
      </Chip>
      <Chip aria-label="Filter lainnya" title="Filter lainnya" className="px-0 size-11 justify-center">
        <SlidersHorizontal className="size-4" aria-hidden />
      </Chip>
      {options.map((opt) => (
        <Chip
          key={opt.value}
          selected={opt.value === value}
          tone={opt.tone}
          className="shrink-0"
          onClick={() => {
            setValue(opt.value);
            onChange?.(opt.value);
          }}
        >
          {opt.label}
        </Chip>
      ))}
    </div>
  );
}
