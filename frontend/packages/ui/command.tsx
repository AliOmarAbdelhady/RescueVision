import { useId, useRef, useState } from "react";
import { useForm } from "@tanstack/react-form";
import type { ZodType } from "zod";
import { Action, Field } from "./web";
import type { Locale } from "./shared";

export interface Input {
  key: string;
  label: string;
  initial?: string;
  limit: number;
  schema: ZodType;
  choices?: { value: string; label: string }[];
}
interface Props {
  locale: Locale;
  label: string;
  inputs?: Input[];
  run: (values: Record<string, string>) => Promise<string>;
  describe: (error: unknown) => string;
  after: () => Promise<void>;
}

function Choice({ item, value, change, prompt, error }: {
  item: Input; value: string; change: (value: string) => void; prompt: string; error?: string;
}) {
  const id = useId();
  return <div className="grid gap-2">
    <label htmlFor={id}>{item.label}</label>
    <select id={id} className="min-block-11 min-inline-0 rounded-md border border-fg-muted bg-surface px-3 text-fg"
      aria-invalid={Boolean(error)} value={value} onChange={event => { change(event.target.value); }}>
      <option value="">{prompt}</option>
      {item.choices?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
    {error && <span role="alert">{error}</span>}
  </div>;
}

export function Command({ locale, label, inputs = [], run, describe, after }: Props) {
  const { t } = locale;
  const [open, toggle] = useState(false);
  const [message, show] = useState("");
  const [failure, fail] = useState("");
  const lock = useRef(false);
  const form = useForm({
    defaultValues: Object.fromEntries(inputs.map(item => [item.key, item.initial ?? ""])),
    onSubmit: async ({ value }) => {
      if (lock.current) return;
      lock.current = true;
      fail("");
      try {
        const result = await run(value);
        show(result);
        toggle(false);
        form.reset();
        await after();
      } catch (error) {
        fail(describe(error));
      } finally {
        lock.current = false;
      }
    },
  });
  return <div className="grid gap-2">
    {message && <p role="status">{message}</p>}
    {!open && <Action variant="secondary" label={label} onPress={() => {
      show(""); fail(""); toggle(true);
    }} />}
    {open && <form className="grid gap-3 rounded-md border border-fg-muted bg-surface p-3 text-fg"
      onSubmit={event => {
        event.preventDefault();
        form.handleSubmit().catch((error: unknown) => { fail(describe(error)); });
      }}>
      <strong>{label}</strong>
      {inputs.map(item => <form.Field name={item.key} key={item.key} validators={{
        onSubmit: ({ value }) => item.schema.safeParse(value).success ? undefined : t("invalidField"),
      }}>
        {field => {
          const error = field.state.meta.errors.length ? t("invalidField") : undefined;
          const value = field.state.value;
          return item.choices
            ? <Choice item={item} prompt={t("selectOption")} value={value} change={field.handleChange} error={error} />
            : <Field label={item.label} maxLength={item.limit} value={value} onChange={field.handleChange} error={error} />;
        }}
      </form.Field>)}
      <form.Subscribe selector={state => state.isSubmitting}>
        {working => <>
          <Action submit label={t(working ? "loading" : "continueAction")} disabled={working} onPress={() => undefined} />
          <Action variant="secondary" label={t("cancel")} disabled={working} onPress={() => {
            form.reset(); toggle(false); fail("");
          }} />
        </>}
      </form.Subscribe>
    </form>}
    {failure && <p role="alert">{failure}</p>}
  </div>;
}
