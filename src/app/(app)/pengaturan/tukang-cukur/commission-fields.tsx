"use client";

import { useState } from "react";
import { Field, Input, Select } from "@/components/ui/field";
import { RupiahInput } from "@/components/ui/rupiah-input";
import { COMMISSION_OPTIONS, COMMISSION_VALUE_LABEL, type CommissionType } from "@/lib/barber";

/** Commission type + value inputs; the value input switches between % and Rupiah. */
export function CommissionFields({
  defaultType = "persen",
  defaultValue,
  errors,
  idPrefix,
}: {
  defaultType?: CommissionType;
  defaultValue?: number;
  errors: Record<string, string | undefined>;
  idPrefix: string;
}) {
  const [type, setType] = useState<CommissionType>(defaultType);
  const valueId = `${idPrefix}-commission_value`;
  const invalid = errors.commission_value ? true : undefined;
  const sameType = type === defaultType;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field label="Jenis bagi hasil" htmlFor={`${idPrefix}-commission_type`} error={errors.commission_type}>
        <Select
          id={`${idPrefix}-commission_type`}
          name="commission_type"
          value={type}
          onChange={(e) => setType(e.target.value as CommissionType)}
        >
          {COMMISSION_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label={COMMISSION_VALUE_LABEL[type]}
        htmlFor={valueId}
        error={errors.commission_value}
        hint={type === "gaji_tetap" ? "Catatan untuk laporan; komisi per transaksi 0." : undefined}
      >
        {type === "persen" ? (
          <div className="relative">
            <Input
              key="persen"
              id={valueId}
              name="commission_value"
              inputMode="decimal"
              defaultValue={sameType && defaultValue !== undefined ? String(defaultValue).replace(".", ",") : ""}
              aria-invalid={invalid}
              className="pr-10"
            />
            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted">%</span>
          </div>
        ) : (
          <RupiahInput
            key={type}
            id={valueId}
            name="commission_value"
            defaultValue={sameType ? defaultValue : undefined}
            aria-invalid={invalid}
          />
        )}
      </Field>
    </div>
  );
}
