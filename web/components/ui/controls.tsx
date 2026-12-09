"use client";

import { useState, type ReactNode } from "react";

export function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">{title}</h2>
        {action}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="text-muted">{label}</span>
      {children}
    </div>
  );
}

export function GhostButton({
  children,
  onClick,
  onBlur,
  disabled,
  tone = "default",
}: {
  children: ReactNode;
  onClick: () => void;
  onBlur?: () => void;
  disabled?: boolean;
  tone?: "default" | "accent" | "danger" | "armed";
}) {
  const tones = {
    default: "border-border text-foreground hover:border-muted",
    accent: "border-accent/50 text-accent hover:bg-accent/10",
    danger: "border-border text-muted hover:border-red-400/60 hover:text-red-300",
    armed: "border-red-400/70 bg-red-400/10 text-red-300",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      onBlur={onBlur}
      disabled={disabled}
      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${tones[tone]}`}
    >
      {children}
    </button>
  );
}

/** Runs `onConfirm` on the second click when `guard` is set; moving focus away cancels. */
export function ConfirmButton({
  children,
  confirmLabel,
  onConfirm,
  guard = true,
  disabled,
  tone,
}: {
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  guard?: boolean;
  disabled?: boolean;
  tone?: "default" | "accent" | "danger";
}) {
  const [armed, setArmed] = useState(false);
  const asking = armed && guard;

  return (
    <GhostButton
      tone={asking ? "armed" : tone}
      disabled={disabled}
      onBlur={() => setArmed(false)}
      onClick={() => {
        setArmed(guard && !armed);
        if (!guard || armed) onConfirm();
      }}
    >
      {asking ? confirmLabel : children}
    </GhostButton>
  );
}

export function Stepper({
  value,
  min,
  max,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
}) {
  const button =
    "grid size-7 place-items-center rounded-md border border-border text-base leading-none hover:border-muted disabled:opacity-40";
  return (
    <div className="flex items-center gap-2">
      <button type="button" className={button} disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`Fewer ${label}`}>
        −
      </button>
      <span className="w-5 text-center font-mono tabular-nums">{value}</span>
      <button type="button" className={button} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`More ${label}`}>
        +
      </button>
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex rounded-md border border-border p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={option.value === value}
          className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
            option.value === value ? "bg-accent text-background" : "text-muted hover:text-foreground"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function NumberField({
  value,
  onCommit,
  suffix,
  label,
}: {
  value: number;
  onCommit: (value: number) => void;
  suffix: string;
  label: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    if (draft === null) return;
    const parsed = Number(draft);
    if (draft.trim() !== "" && Number.isFinite(parsed)) onCommit(parsed);
    setDraft(null);
  };

  return (
    <label className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1 focus-within:border-accent">
      <input
        aria-label={label}
        inputMode="numeric"
        value={draft ?? String(value)}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") setDraft(null);
        }}
        className="w-14 bg-transparent text-right font-mono tabular-nums outline-none"
      />
      <span className="text-xs text-muted">{suffix}</span>
    </label>
  );
}
