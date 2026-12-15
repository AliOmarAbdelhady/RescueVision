import { useState } from "react";
import { Text, View } from "react-native";
import { useForm } from "@tanstack/react-form";
import { z } from "zod";
import type { language } from "@rescuevision/i18n";
import { Photo } from "./photo";
import type { Gateway, Scope } from "@rescuevision/api";
import { Action, Field, RecoveryBoundary } from "@rescuevision/ui/native";
import { foregroundFix } from "../services";
import type { Queue } from "./queue";

type Locale = ReturnType<typeof language>;
const decimal = z.string().trim().transform(value => value.replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
  .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776)).replace("٫", "."))
  .pipe(z.string().regex(/^-?\d+(?:\.\d+)?$/)).transform(Number);
const payload = z.object({
  latitude: decimal.pipe(z.number().min(-90).max(90)),
  longitude: decimal.pipe(z.number().min(-180).max(180)),
  sosAccuracy: decimal.pipe(z.number().min(0.01).max(10000)),
  sosMessage: z.string().trim().max(500),
});
const fields = ["latitude", "longitude", "sosAccuracy", "sosMessage"] as const;
interface Props { client: Gateway; scope: Scope; incident: string; queue: Queue; locale: Locale }

export function SosForm({ client, scope, incident, queue, locale }: Props) {
  const actor = scope.actor;
  const [media, setMedia] = useState<string>();
  const [version, resetPhoto] = useState(0);
  function attach(id?: string) {
    setMedia(id);
    resetPhoto(n => n + 1);
  }
  const { t } = locale;
  const [finding, wait] = useState(false);
  const [failed, fail] = useState(false);
  const [stamp, record] = useState<number>();
  const [problem, report] = useState<"invalidField" | "sosStorage" | "sosSaved">();
  const form = useForm({
    defaultValues: { latitude: "", longitude: "", sosAccuracy: "", sosMessage: "" },
    onSubmit: async ({ value }) => {
      const parsed = payload.safeParse(value);
      if (!parsed.success) { report("invalidField"); return; }
      const { latitude: lat, longitude: lon, sosAccuracy, sosMessage } = parsed.data;
      const saved = await queue.run(box => box.enqueue(actor, "sos.raise", incident, {
        location: { lat, lon }, location_error_m: sosAccuracy, message: sosMessage || null, ...(media ? { media_id: media } : {}),
      }));
      if (saved) { attach(); form.reset(); record(undefined); report("sosSaved"); }
    },
  });

  async function locate() {
    wait(true);
    fail(false);
    try {
      const fix = await foregroundFix();
      if (typeof fix?.accuracy !== "number") { fail(true); return; }
      form.setFieldValue("latitude", String(fix.lat));
      form.setFieldValue("longitude", String(fix.lon));
      form.setFieldValue("sosAccuracy", String(fix.accuracy));
      record(fix.timestamp);
    } finally { wait(false); }
  }

  const measured = stamp === undefined ? undefined : t("sosFix").replace("{time}", new Date(stamp).toLocaleString(locale.locale));
  return <View className="gap-2">
    <Action variant="secondary" label={t(finding ? "loading" : "sosLocate")} disabled={finding || queue.busy}
      onPress={() => { locate().catch(() => { fail(true); }); }} />
    {failed && <Text accessibilityRole="alert" className="text-fg">{t("sosManual")}</Text>}
    {measured && <Text className="text-fg">{measured}</Text>}
    {fields.map(name => <form.Field name={name} key={name}>
      {field => <Field label={t(name)} value={field.state.value} maxLength={name === "sosMessage" ? 500 : 24}
        onChange={value => {
          field.handleChange(value);
          report(undefined);
          if (name !== "sosMessage") record(undefined);
        }} />}
    </form.Field>)}
    {problem && <Text className="text-fg" accessibilityRole="alert">{t(problem)}</Text>}
    <Action label={t("sosSend")} disabled={queue.busy || queue.warning}
      onPress={() => { form.handleSubmit().catch(() => { report("sosStorage"); }); }} />
    {media ? <>
      <Text className="text-fg">{t("sosPhotoIncluded")}</Text>
      <Action variant="secondary" label={t("sosPhotoRemove")} onPress={() => { attach(); }} />
    </> : <RecoveryBoundary locale={locale}>
      <Photo key={version} client={client} scope={scope} locale={locale} incident={incident} attach={attach} />
    </RecoveryBoundary>}
  </View>;
}
