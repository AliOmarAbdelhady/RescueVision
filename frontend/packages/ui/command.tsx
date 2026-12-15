import { useEffect, useId, useRef, useState } from "react";
import { useForm } from "@tanstack/react-form";
import type { ZodType } from "zod";
import { Action, Field } from "./controls";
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
interface Props {
  locale: Locale;
  label: string;
  inputs?: Input[];
  run: (values: Record<string, string>) => Promise<string>;
  describe: (error: unknown, keys: string[]) => Failure;
  after: () => Promise<void>;
}

function Choice({ item, value, change, prompt, error }: {
  item: Input; value: string; change: (value: string) => void; prompt: string; error?: string;
}) {
  const id = useId();
  const hint = id + "-error";
  return <div className="grid gap-2">
    <label htmlFor={id}>{item.label}</label>
    <select id={id} className="min-block-11 min-inline-0 rounded-md border border-fg-muted bg-surface px-3 text-fg"
      aria-invalid={Boolean(error)} aria-describedby={error ? hint : undefined} value={value}
      onChange={event => { change(event.target.value); }}>
      <option value="">{prompt}</option>
      {item.choices?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
    {error && <span role="alert" id={hint}>{error}</span>}
  </div>;
}

export function Command({ locale, label, inputs = [], run, describe, after }: Props) {
  const { t } = locale;
  const [open, toggle] = useState(false);
  const [message, show] = useState("");
  const [failure, fail] = useState("");
  const [rejected, reject] = useState<Record<string, string>>({});
  const lock = useRef(false);
  const keys = inputs.map(item => item.key);
  const heading = useRef<HTMLElement>(null);
  useEffect(() => { if (open) heading.current?.focus(); }, [open]);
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
        toggle(false);
        form.reset();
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
    form.reset();
    toggle(false);
    fail("");
    reject({});
  }
  return <div className="grid gap-2">
    {message && <p role="status">{message}</p>}
    {!open && <Action variant="secondary" label={label} onPress={() => {
      show(""); fail(""); toggle(true);
    }} />}
    {open && <form className="grid gap-3 rounded-md border border-fg-muted bg-surface p-3 text-fg" aria-label={label}
      onSubmit={event => {
        event.preventDefault();
        form.handleSubmit().catch((error: unknown) => { fail(describe(error, keys).message); });
      }}>
      <strong ref={heading} tabIndex={-1}>{label}</strong>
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
        {working => <>
          <Action submit label={t(working ? "loading" : "continueAction")} disabled={working} onPress={() => undefined} />
          <Action variant="secondary" label={t("cancel")} disabled={working} onPress={close} />
        </>}
      </form.Subscribe>
    </form>}
    {failure && <p role="alert">{failure}</p>}
  </div>;
}
