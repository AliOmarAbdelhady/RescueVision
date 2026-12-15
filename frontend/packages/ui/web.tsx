import { useId } from "react";
import { Boundary, freshness, type ActionProps, type BoundaryProps, type FieldProps } from "./shared";

const actions = {
  primary: "min-block-11 min-inline-11 rounded-md bg-accent px-4 py-2 text-surface focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fg disabled:opacity-60",
  secondary: "min-block-11 min-inline-11 rounded-md border border-fg-muted bg-surface-raised px-4 py-2 text-fg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fg disabled:opacity-60",
};

export function Action({ label, onPress, disabled, variant = "primary", submit }: ActionProps & { submit?: boolean }) {
  return <button type={submit ? "submit" : "button"} className={actions[variant]} disabled={disabled} onClick={onPress}>{label}</button>;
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

export function RecoveryBoundary(props: BoundaryProps) {
  const { locale, updatedAt } = props;
  return <Boundary {...props} fallback={(retry) => (
    <section className="grid gap-3 rounded-lg bg-surface-raised p-4 text-fg" dir={locale.dir}>
      <p role="alert">{locale.t("failure")}</p>
      <p>{freshness(locale, updatedAt)}</p>
      <Action label={locale.t("retry")} onPress={retry} />
    </section>
  )} />;
}
export { Command, type Input } from "./command";
