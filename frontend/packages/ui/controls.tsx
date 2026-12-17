import { useId } from "react";
import type { ActionProps, FieldProps } from "./shared";

const actions = {
  primary: "min-block-11 min-inline-11 rounded-md bg-accent px-4 py-2 text-surface focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fg disabled:opacity-60",
  secondary: "min-block-11 min-inline-11 rounded-md border border-fg-muted bg-surface-raised px-4 py-2 text-fg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fg disabled:opacity-60",
};

export function Action({ label, onPress, disabled, variant = "primary", submit, expanded }: ActionProps & { submit?: boolean; expanded?: boolean }) {
  return <button type={submit ? "submit" : "button"} className={actions[variant]} aria-expanded={expanded} disabled={disabled} onClick={onPress}>{label}</button>;
}

export function Field({ label, value, onChange, maxLength, error, secret }: FieldProps) {
  const id = useId();
  const hint = id + "-error";
  return (
    <div className="grid gap-2 text-fg">
      <label htmlFor={id}>{label}</label>
      <input id={id} value={value} type={secret ? "password" : "text"}
        className="min-inline-0 min-block-11 rounded-md border border-fg-muted bg-surface px-3 focus-visible:outline-2 focus-visible:outline-accent"
        onChange={(event) => { onChange(event.currentTarget.value); }}
        maxLength={maxLength} aria-invalid={Boolean(error)} aria-describedby={error ? hint : undefined} />
      {error && <span role="alert" id={hint}>{error}</span>}
    </div>
  );
}

export function FileField({ label, accept, disabled, choose }: {
  label: string; accept: string; disabled: boolean; choose: (file?: File) => void;
}) {
  const id = useId();
  return <div className="grid min-inline-0 gap-2">
    <label htmlFor={id}>{label}</label>
    <input id={id} type="file" accept={accept} disabled={disabled}
      className="min-inline-0 min-block-11 rounded-md border border-fg-muted bg-surface p-2 text-fg focus-visible:outline-2 focus-visible:outline-accent"
      onChange={event => { choose(event.currentTarget.files?.[0]); }} />
  </div>;
}
