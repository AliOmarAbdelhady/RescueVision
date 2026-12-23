import { Check, ChevronDown, Eye, EyeOff, FileCheck, FileUp, FolderUp, type LucideIcon } from "lucide-react";
import { useId, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import type { ActionProps, FieldProps } from "./shared";
import { Bone, type BoneSize } from "./skeleton";

const actions = {
  primary: "max-inline-full justify-self-start min-block-11 min-inline-11 cursor-pointer rounded-lg bg-accent shadow-none px-4 py-2 text-sm font-semibold wrap-anywhere text-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60",
  secondary: "max-inline-full justify-self-start min-block-11 min-inline-11 cursor-pointer rounded-lg border border-border bg-field/55 shadow-none hover:border-accent/45 hover:bg-field px-4 py-2 text-sm font-medium wrap-anywhere text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60",
};

export interface ActionAppearance {
  icon?: LucideIcon;
  compact?: boolean;
  destructive?: boolean;
}

interface ButtonProps extends ActionProps, ActionAppearance {
  submit?: boolean;
  expanded?: boolean;
  pressed?: boolean;
  subject?: string;
}
// Loading states only: a button that is not decided yet, or whose words are the missing data.
// `bone` is the length of those words; `true` takes the length of the label.
interface Waiting { pending?: boolean; bone?: BoneSize | number | true }

export function Action({ label, onPress, disabled, variant = "primary", submit, expanded, pressed,
  icon: Icon, compact, destructive, subject, pending, bone }: ButtonProps & Waiting) {
  const short = Boolean(Icon && compact && !subject);
  return <button data-action={variant} data-pending={pending} type={submit ? "submit" : "button"} className={actions[variant]} aria-expanded={expanded} aria-pressed={pressed}
    data-destructive={destructive ? true : undefined} data-compact={short || undefined} data-subject={subject ? "" : undefined}
    title={short || subject ? label : undefined} aria-label={short || subject ? label : undefined}
    disabled={disabled} onClick={onPress}>
    {Icon && <Icon data-glyph="" aria-hidden className="block-4.5 inline-4.5 shrink-0" />}
    {subject ? <bdi className="min-inline-0 grow text-start">{subject}</bdi> : short ? <span>{label}</span> : bone ? <span>{bone === true ? <Bone>{label}</Bone> : typeof bone === "number" ? <Bone words={bone} /> : <Bone size={bone} />}</span> : label}
    {expanded !== undefined && <ChevronDown data-chevron="" aria-hidden className="block-4 inline-4 shrink-0" />}
  </button>;
}

export function Toggle({ label, checked, onChange, error, state, disabled }: {
  label: string; checked: boolean; onChange: (checked: boolean) => void; error?: string; state?: string; disabled?: boolean;
}) {
  const hint = useId();
  return <div className="grid min-inline-0 content-start gap-1.5">
    <label data-toggle="" className="flex min-block-12 min-inline-0 cursor-pointer items-center gap-2 rounded-lg border border-border bg-field/60 px-3 py-2 text-sm font-medium">
      <span className="me-auto min-inline-0 wrap-anywhere">{label}</span>
      {state && <span aria-hidden className="text-xs text-fg-muted">{state}</span>}
      <span className="relative inline-11 shrink-0">
        <input className="peer absolute inset-0 block-full inline-full cursor-pointer opacity-0 disabled:cursor-not-allowed" type="checkbox" role="switch" checked={checked} disabled={disabled}
          aria-invalid={Boolean(error)} aria-describedby={error ? hint : undefined}
          onChange={event => { onChange(event.currentTarget.checked); }} />
        <span aria-hidden data-track="" className="pointer-events-none flex block-6 items-center rounded-full bg-fg-muted px-0.5 shadow-inset peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
          <span className="grid block-5 inline-5 place-items-center rounded-full bg-surface text-accent shadow-action">
            {checked && <Check className="block-3.5 inline-3.5" />}
          </span>
        </span>
      </span>
    </label>
    {error && <span role="alert" id={hint} className="text-sm font-medium text-severity-critical">{error}</span>}
  </div>;
}

const fieldStyle = "min-block-11 min-inline-0 inline-full rounded-lg border border-fg-muted/70 bg-surface shadow-inset px-3 py-2 text-base text-fg caret-accent file:me-3 file:cursor-pointer file:rounded-sm file:bg-surface-raised file:px-3 file:py-1 file:text-sm file:font-medium file:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-invalid:border-severity-critical disabled:opacity-60";

// The native select keeps keyboard search, form semantics and system pickers.
export function Select({ children, ...props }: Omit<ComponentPropsWithoutRef<"select">, "className" | "multiple" | "size">) {
  return <span data-choice="" className="relative grid min-inline-0 items-center">
    <select {...props} className={fieldStyle}>{children}</select>
    <ChevronDown aria-hidden className="pointer-events-none absolute end-4 block-5 inline-5 text-accent" />
  </span>;
}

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
        className="z-10 me-1 grid block-11 inline-11 justify-self-end place-items-center rounded-full text-fg-muted hover:bg-accent/10 hover:text-accent">
        <Icon key={String(visible)} aria-hidden className="block-5 inline-5" />
      </button>}
    </>}
  </LabeledControl>;
}

export function FileField({ label, accept, disabled, choose }: {
  label: string; accept: string; disabled: boolean; choose: (file?: File) => void;
}) {
  const [name, keep] = useState<string>();
  return <Drop label={label} name={name}><input type="file" aria-label={label} className={pick} accept={accept} disabled={disabled}
    onChange={event => { const file = event.currentTarget.files?.[0]; keep(file?.name); choose(file); }} /></Drop>;
}

// The browser writes its own words on a file input, in its own language. The input covers this field instead,
// so a click, a dropped file and the keyboard still reach it.
const pick = "absolute inset-0 block-full inline-full cursor-pointer opacity-0 disabled:cursor-not-allowed";
function Drop({ label, name, folder, children }: { label: string; name?: string; folder?: boolean; children: ReactNode }) {
  const Icon = name ? FileCheck : folder ? FolderUp : FileUp;
  return <div data-drop="" className="relative flex min-block-14 inline-full max-inline-xl min-inline-0 items-center gap-3 rounded-xl border border-dashed border-field-edge bg-field px-4 py-2 text-fg transition-colors hover:border-accent has-disabled:opacity-60 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
    <Icon aria-hidden className="block-5 inline-5 shrink-0 text-accent" />
    <span aria-hidden className="grid min-inline-0 text-sm font-medium wrap-anywhere">{label}{name && <bdi className="font-normal text-fg-muted">{name}</bdi>}</span>
    {children}
  </div>;
}

// The folder picker has no standard attribute. Browsers without it fall back to choosing files.
export function FilesField({ label, accept, disabled, folder, choose }: {
  label: string; accept?: string; disabled?: boolean; folder?: boolean; choose: (files: File[]) => void;
}) {
  return <Drop label={label} folder={folder}>
    <input type="file" aria-label={label} className={pick} multiple accept={accept} disabled={disabled}
      ref={element => { element?.toggleAttribute("webkitdirectory", Boolean(folder)); }}
      onChange={event => {
        const files = Array.from(event.currentTarget.files ?? []);
        // Let the same folder be chosen again.
        event.currentTarget.value = "";
        if (files.length) choose(files);
      }} />
  </Drop>;
}
