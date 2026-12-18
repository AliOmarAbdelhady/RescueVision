import { useId, type ReactNode } from "react";
import type { ActionProps, FieldProps } from "./shared";

const actions = {
  primary: "min-block-11 min-inline-11 cursor-pointer rounded-md bg-accent px-4 py-2 text-sm font-semibold wrap-anywhere text-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg disabled:cursor-not-allowed disabled:opacity-60",
  secondary: "min-block-11 min-inline-11 cursor-pointer rounded-md border border-fg-muted/60 bg-surface-raised/75 px-4 py-2 text-sm font-medium wrap-anywhere text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60",
};

export function Action({ label, onPress, disabled, variant = "primary", submit, expanded }: ActionProps & { submit?: boolean; expanded?: boolean }) {
  return <button type={submit ? "submit" : "button"} className={actions[variant]} aria-expanded={expanded} disabled={disabled} onClick={onPress}>{label}</button>;
}

const fieldStyle = "min-block-11 min-inline-0 inline-full rounded-md border border-fg-muted/70 bg-surface px-3 py-2 text-base text-fg caret-accent file:me-3 file:cursor-pointer file:rounded-sm file:bg-surface-raised file:px-3 file:py-1 file:text-sm file:font-medium file:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-invalid:border-severity-critical disabled:opacity-60";

interface ControlProps {
  id: string;
  "aria-invalid": boolean;
  "aria-describedby"?: string;
  className: string;
}

export function LabeledControl({ label, error, children }: {
  label: string; error?: string; children: (props: ControlProps) => ReactNode;
}) {
  const id = useId();
  const hint = id + "-error";
  return (
    <div className="grid min-inline-0 content-start gap-1.5 text-fg">
      <label className="text-sm font-medium wrap-anywhere" htmlFor={id}>{label}</label>
      {children({
        id,
        "aria-invalid": Boolean(error),
        "aria-describedby": error ? hint : undefined,
        className: fieldStyle,
      })}
      {error && <span className="text-sm font-medium text-severity-critical" role="alert" id={hint}>{error}</span>}
    </div>
  );
}

export function Field({ label, value, onChange, maxLength, error, secret }: FieldProps) {
  return <LabeledControl label={label} error={error}>
    {control => <input {...control} value={value} type={secret ? "password" : "text"}
      onChange={(event) => { onChange(event.currentTarget.value); }} maxLength={maxLength} />}
  </LabeledControl>;
}

export function FileField({ label, accept, disabled, choose }: {
  label: string; accept: string; disabled: boolean; choose: (file?: File) => void;
}) {
  return <LabeledControl label={label}>
    {control => <input {...control} type="file" accept={accept} disabled={disabled}
      onChange={event => { choose(event.currentTarget.files?.[0]); }} />}
  </LabeledControl>;
}
