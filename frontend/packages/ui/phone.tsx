import { useForm } from "@tanstack/react-form";
import { z } from "zod";
import type { language } from "@rescuevision/i18n";
import type { ComponentType, ReactNode } from "react";
import { phoneDigits } from "./profile";
import type { ActionProps, FieldProps } from "./shared";

const schema = z.string().regex(/^\+[1-9][0-9]{6,14}$/);

// The number that gets the text message. The code itself is typed in CodeEntry.
export function PhoneForm({ Field, Action, wrap, locale: { t }, value: number = "", busy, submit, invalid, fail }: {
  Field: ComponentType<FieldProps>; Action: ComponentType<ActionProps>; wrap?: (content: ReactNode, confirm: () => void) => ReactNode;
  locale: ReturnType<typeof language>; value?: string; busy: boolean; invalid: boolean;
  submit: (phone: string) => Promise<void>; fail: () => void;
}) {
  const form = useForm({
    defaultValues: { phone: number },
    onSubmit: ({ value }) => submit(value.phone),
  });
  const confirm = () => { form.handleSubmit().catch(fail); };
  const content = <>
    <form.Field name="phone" validators={{ onSubmit: ({ value }) => schema.safeParse(value).success ? undefined : t("invalidField") }}>
      {field => <Field label={t("citizenPhone")} value={field.state.value} inputMode="tel" maxLength={16} readOnly={busy}
        error={invalid || field.state.meta.errors.length ? t("invalidField") : undefined}
        onChange={input => { field.handleChange(phoneDigits(input)); }} />}
    </form.Field>
    <Action disabled={busy} label={t("citizenSend")} onPress={confirm} />
  </>;
  return wrap ? wrap(content, confirm) : content;
}
