import { useAnimate } from "framer-motion/mini";
import { ChevronDown, Eye, EyeOff } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import type { ActionProps, FieldProps } from "./shared";

const actions = {
  primary: "min-block-11 min-inline-11 cursor-pointer rounded-lg bg-accent shadow-none px-4 py-2 text-sm font-semibold wrap-anywhere text-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60",
  secondary: "min-block-11 min-inline-11 cursor-pointer rounded-lg border border-border bg-field/55 shadow-none hover:border-accent/45 hover:bg-field px-4 py-2 text-sm font-medium wrap-anywhere text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60",
};

export function Action({ label, onPress, disabled, variant = "primary", submit, expanded, pressed }: ActionProps & { submit?: boolean; expanded?: boolean; pressed?: boolean }) {
  const [scope, animate] = useAnimate<HTMLButtonElement>();
  function release() {
    const button = scope.current;
    if (typeof button.animate !== "function" || disabled || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    void animate(button, { transform: ["scale(.975)", "scale(1.008)", "scale(1)"] },
      { duration: .19, ease: "easeOut" });
  }
  return <button ref={scope} data-action={variant} onPointerUp={release} onPointerDown={event => {
    if (typeof event.currentTarget.getAnimations === "function") event.currentTarget.getAnimations().forEach(animation => { animation.cancel(); });
  }} type={submit ? "submit" : "button"} className={actions[variant]} aria-expanded={expanded} aria-pressed={pressed}
    disabled={disabled} onClick={onPress}>
    {label}
    {expanded !== undefined && <ChevronDown aria-hidden className="block-4 inline-4 shrink-0" />}
  </button>;
}

const fieldStyle = "min-block-11 min-inline-0 inline-full rounded-lg border border-fg-muted/70 bg-surface shadow-inset px-3 py-2 text-base text-fg caret-accent file:me-3 file:cursor-pointer file:rounded-sm file:bg-surface-raised file:px-3 file:py-1 file:text-sm file:font-medium file:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-invalid:border-severity-critical disabled:opacity-60";

interface ControlProps {
  id: string;
  "aria-invalid": boolean;
  "aria-describedby"?: string;
  className: string;
}

export function LabeledControl({ label, error, children, floating = false }: {
  label: string; error?: string; floating?: boolean; children: (props: ControlProps) => ReactNode;
}) {
  const id = useId();
  const hint = id + "-error";
  return (
    <div className="grid min-inline-0 content-start gap-1.5 text-fg">
      <div data-floating={floating || undefined} className="grid min-inline-0 gap-1.5">
        <label className="text-sm font-medium wrap-anywhere" htmlFor={id}>{label}</label>
        {children({
          id,
          "aria-invalid": Boolean(error),
          "aria-describedby": error ? hint : undefined,
          className: fieldStyle,
        })}
      </div>
      {error && <span className="text-sm font-medium text-severity-critical" role="alert" id={hint}>{error}</span>}
    </div>
  );
}

export function Field({ label, value, onChange, maxLength, error, secret, passwordLocale, readOnly, inputMode }: FieldProps) {
  const [visible, reveal] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return <LabeledControl floating label={label} error={error}>
    {control => <>
      <input {...control} readOnly={readOnly} inputMode={inputMode} autoComplete={inputMode === "numeric" ? "one-time-code" : inputMode} dir={inputMode ? "ltr" : undefined} placeholder=" " value={value} type={secret && !visible ? "password" : "text"}
        onChange={event => { onChange(event.currentTarget.value); }} maxLength={maxLength} />
      {secret && passwordLocale && <button type="button" data-eye="" aria-controls={control.id}
        aria-label={passwordLocale.t(visible ? "hidePassword" : "showPassword")}
        onMouseDown={event => { event.preventDefault(); }} onClick={() => { reveal(!visible); }}
        className="z-10 me-1 grid block-11 inline-11 justify-self-end place-items-center rounded-full text-fg-muted hover:bg-gold/10 hover:text-gold">
        <Icon key={String(visible)} aria-hidden className="block-5 inline-5" />
      </button>}
    </>}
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

// The folder picker has no standard attribute. Browsers without it fall back to choosing files.
export function FilesField({ label, accept, disabled, folder, choose }: {
  label: string; accept?: string; disabled?: boolean; folder?: boolean; choose: (files: File[]) => void;
}) {
  return <LabeledControl label={label}>
    {control => <input {...control} type="file" multiple accept={accept} disabled={disabled}
      ref={element => { element?.toggleAttribute("webkitdirectory", Boolean(folder)); }}
      onChange={event => {
        const files = Array.from(event.currentTarget.files ?? []);
        // Let the same folder be chosen again.
        event.currentTarget.value = "";
        if (files.length) choose(files);
      }} />}
  </LabeledControl>;
}
