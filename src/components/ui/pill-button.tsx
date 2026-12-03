import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cx } from "@/lib/cx";

type Variant = "primary" | "secondary" | "accent";

const variantClass: Record<Variant, string> = {
  primary: "bg-surface-dark text-white hover:bg-black",
  secondary: "bg-surface text-ink hover:bg-white/70",
  accent: "bg-accent text-accent-ink hover:brightness-95",
};

const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-chip px-5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

type CommonProps = {
  variant?: Variant;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
};

type PillButtonProps = CommonProps &
  (
    | ({ href: string } & Omit<ComponentProps<typeof Link>, "className" | "children">)
    | ({ href?: undefined } & Omit<ComponentProps<"button">, "className" | "children">)
  );

export function PillButton({
  variant = "primary",
  icon,
  children,
  className,
  ...rest
}: PillButtonProps) {
  const classes = cx(base, variantClass[variant], className);
  const content = (
    <>
      {icon}
      {children}
    </>
  );
  if (rest.href !== undefined) {
    return (
      <Link className={classes} {...(rest as ComponentProps<typeof Link>)}>
        {content}
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={classes}
      {...(rest as ComponentProps<"button">)}
    >
      {content}
    </button>
  );
}

type RoundButtonProps = Omit<ComponentProps<"button">, "children"> & {
  icon: ReactNode;
  /** Accessible name; icons alone are not read by screen readers. */
  label: string;
  variant?: "dark" | "light";
};

/** Round icon-only action button (44px). */
export function RoundButton({
  icon,
  label,
  variant = "dark",
  className,
  ...rest
}: RoundButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
        variant === "dark"
          ? "bg-surface-dark text-white hover:bg-black"
          : "bg-surface text-ink hover:bg-bg",
        className,
      )}
      {...rest}
    >
      {icon}
    </button>
  );
}
