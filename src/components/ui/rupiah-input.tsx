"use client";

import { useState, type ComponentProps } from "react";
import { Input } from "./field";

const fmt = new Intl.NumberFormat("id-ID");

/** Rupiah text input: shows thousand separators while typing ("1.200.000"); server strips them. */
export function RupiahInput({
  defaultValue,
  ...rest
}: Omit<ComponentProps<"input">, "type" | "value" | "onChange" | "defaultValue"> & {
  defaultValue?: string | number | null;
}) {
  const initial = defaultValue != null && defaultValue !== "" ? fmt.format(Number(defaultValue)) : "";
  const [value, setValue] = useState(initial);
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-muted">
        Rp
      </span>
      <Input
        {...rest}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        className="pl-11 tabular-nums"
        value={value}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, 10);
          setValue(digits ? fmt.format(Number(digits)) : "");
        }}
      />
    </div>
  );
}
