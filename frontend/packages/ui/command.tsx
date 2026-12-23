import { Bearing } from "./bearing";
import { useEffect, useRef, useState } from "react";
import { useForm } from "@tanstack/react-form";
import type { ZodType } from "zod";
import { Check, LoaderCircle, X } from "lucide-react";
import { Action, Field, LabeledControl, Select, Toggle, type ActionAppearance } from "./controls";
import type { Locale } from "./shared";

export interface Input {
  key: string;
  label: string;
  initial?: string;
  limit: number;
  schema: ZodType;
  choices?: { value: string; label: string }[];
}
export interface Failure {
  message: string;
  fields?: Record<string, string>;
}
// Thrown by run() when values are well formed but do not fit together; nothing was sent.
export class Invalid extends Error {
  constructor(readonly fields: Record<string, string>) {
    super("invalid");
  }
}
interface Props extends ActionAppearance {
  locale: Locale;
  label: string;
  subject?: string;
  primary?: boolean;
  inputs?: Input[];
  run: (values: Record<string, string>) => Promise<string>;
  describe: (error: unknown, keys: string[]) => Failure;
  after: () => Promise<void>;
}

function Choice({ item, value, change, prompt, error }: {
  item: Input; value: string; change: (value: string) => void; prompt: string; error?: string;
}) {
  // A required unanswered decision must retain its empty prompt until the operator chooses.
  if (item.choices?.length === 2 && (item.initial === "yes" || item.initial === "no") &&
    item.choices.some(option => option.value === "yes") && item.choices.some(option => option.value === "no")) {
    return <Toggle label={item.label} checked={value === "yes"} error={error}
      state={item.choices.find(option => option.value === value)?.label}
      onChange={checked => { change(checked ? "yes" : "no"); }} />;
  }
  return <LabeledControl label={item.label} error={error}>
    {control => <Select {...control} value={value} onChange={event => { change(event.target.value); }}>
      <option value="">{prompt}</option>
      {item.choices?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </Select>}
  </LabeledControl>;
}

export function Command({ locale, label, primary, inputs = [], run, describe, after, icon: Icon, compact, destructive, subject }: Props) {
  const { t } = locale;
  const [open, toggle] = useState(false);
  const [message, show] = useState("");
  const [failure, fail] = useState("");
  const [rejected, reject] = useState<Record<string, string>>({});
  const lock = useRef(false);
  const keys = inputs.map(item => item.key);
  const heading = useRef<HTMLElement>(null);
  const tool = useRef<HTMLDivElement>(null);
  const restore = useRef(false);
  useEffect(() => {
    if (open) heading.current?.focus();
    else if (restore.current) {
      tool.current?.querySelector("button")?.focus();
      restore.current = false;
    }
  }, [open]);
  function dismiss() {
    restore.current = Boolean(tool.current?.contains(document.activeElement));
    toggle(false);
    form.reset();
  }
  const form = useForm({
    defaultValues: Object.fromEntries(inputs.map(item => [item.key, item.initial ?? ""])),
    onSubmit: async ({ value }) => {
      if (lock.current) return;
      lock.current = true;
      fail("");
      reject({});
      try {
        const result = await run(value);
        show(result);
        dismiss();
        await after();
      } catch (error) {
        const found = error instanceof Invalid ? { message: t("invalidField"), fields: error.fields } : describe(error, keys);
        fail(found.message);
        reject(found.fields ?? {});
      } finally {
        lock.current = false;
      }
    },
  });
  function close() {
    dismiss();
    fail("");
    reject({});
  }
  return <div data-tool="" ref={tool} className="grid min-inline-0 content-start gap-2">
    {message && <p className="text-sm font-medium text-status-ok" role="status">{message}</p>}
    {!open && <Action variant={primary ? "primary" : "secondary"} label={label} icon={Icon} compact={compact}
      destructive={destructive} subject={subject} onPress={() => {
      show(""); fail(""); toggle(true);
    }} />}
    {open && <form data-command="" className="grid min-inline-0 gap-5 rounded-xl border border-border bg-glass p-5 text-fg shadow-rim" aria-label={label}
      onSubmit={event => {
        event.preventDefault();
        form.handleSubmit().catch((error: unknown) => { fail(describe(error, keys).message); });
      }}>
      <Bearing />
      <strong className="flex items-center gap-2 text-base font-semibold wrap-anywhere" ref={heading} tabIndex={-1}>
        {Icon && <Icon aria-hidden className="block-5 inline-5 shrink-0 text-gold" />}{label}
      </strong>
      {inputs.map(item => <form.Field name={item.key} key={item.key} validators={{
        onSubmit: ({ value }) => item.schema.safeParse(value).success ? undefined : t("invalidField"),
      }}>
        {field => {
          const error = field.state.meta.errors.length ? t("invalidField") : rejected[item.key];
          const change = (next: string) => {
            reject(current => Object.fromEntries(Object.entries(current).filter(([key]) => key !== item.key)));
            field.handleChange(next);
          };
          return item.choices
            ? <Choice item={item} prompt={t("selectOption")} value={field.state.value} change={change} error={error} />
            : <Field label={item.label} maxLength={item.limit} value={field.state.value} onChange={change} error={error} />;
        }}
      </form.Field>)}
      <form.Subscribe selector={state => state.isSubmitting}>
        {working => <div className="grid grid-cols-2 gap-2 *:justify-center sm:flex sm:flex-wrap">
          <Action submit icon={working ? LoaderCircle : destructive ? Icon : Check} destructive={destructive}
            label={t(working ? "loading" : "continueAction")} disabled={working} onPress={() => undefined} />
          <Action icon={X} variant="secondary" label={t("cancel")} disabled={working} onPress={close} />
        </div>}
      </form.Subscribe>
    </form>}
    {failure && <p className="text-sm font-medium text-severity-critical" role="alert">{failure}</p>}
  </div>;
}
