import { useForm } from "@tanstack/react-form";
import { z } from "zod";
import type { language } from "@rescuevision/i18n";
import type { ComponentType, ReactNode } from "react";
import type { ActionProps, FieldProps } from "./shared";

export function PhoneForm({ Field, Action, wrap, locale: { t }, sent, busy, submit, invalid, fail }: {
  Field: ComponentType<FieldProps>; Action: ComponentType<ActionProps>; wrap?: (content: ReactNode, confirm: () => void) => ReactNode;
  locale: ReturnType<typeof language>; sent: boolean; busy: boolean; invalid: boolean;
  submit: (text: string) => Promise<void>; fail: () => void;
}) {
  const schema = z.string().regex(sent ? /^[0-9]{6}$/ : /^\+[1-9][0-9]{6,14}$/);
  const form = useForm({
    defaultValues: { proof: "" },
    onSubmit: async ({ value, formApi }) => {
      const proof = value.proof;
      if (sent) formApi.reset();
      await submit(proof);
    },
  });
  const confirm = () => { form.handleSubmit().catch(fail); };
  const content = <>
    <form.Field name="proof" validators={{ onSubmit: ({ value }) => schema.safeParse(value).success ? undefined : t("invalidField") }}>
      {field => <Field label={t(sent ? "citizenCode" : "citizenPhone")} value={field.state.value}
        inputMode={sent ? "numeric" : "tel"} secret={sent} maxLength={sent ? 6 : 16} readOnly={busy}
        error={invalid || field.state.meta.errors.length ? t("invalidField") : undefined}
        onChange={input => { field.handleChange(input.replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))); }} />}
    </form.Field>
    <Action disabled={busy} label={t(sent ? "mfaVerify" : "citizenSend")}
      onPress={confirm} />
  </>;
  return wrap ? wrap(content, confirm) : content;
}
