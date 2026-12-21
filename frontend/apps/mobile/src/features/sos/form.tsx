import { Siren, Trash2 } from "lucide-react-native";
import { locationFields, Measure } from "../measure";
import { useState } from "react";
import { Text, View } from "react-native";
import { useForm } from "@tanstack/react-form";
import { z } from "zod";
import type { language } from "@rescuevision/i18n";
import { Photo } from "./photo";
import type { Gateway, Scope } from "@rescuevision/api";
import { Action, Field, RecoveryBoundary } from "@rescuevision/ui/native";
import type { Queue } from "./queue";

type Locale = ReturnType<typeof language>;
const payload = locationFields.extend({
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

  return <View className="gap-3">
    <Measure locale={locale} busy={queue.busy} stamp={stamp} apply={fix => {
      form.setFieldValue("latitude", String(fix.lat));
      form.setFieldValue("longitude", String(fix.lon));
      form.setFieldValue("sosAccuracy", String(fix.accuracy));
      record(fix.timestamp);
    }} />
    {fields.map(name => <form.Field name={name} key={name}>
      {field => <Field label={t(name)} value={field.state.value} maxLength={name === "sosMessage" ? 500 : 24}
        onChange={value => {
          field.handleChange(value);
          report(undefined);
          if (name !== "sosMessage") record(undefined);
        }} />}
    </form.Field>)}
    {problem && <Text className="font-sans text-base font-medium text-severity-high" accessibilityRole="alert">{t(problem)}</Text>}
    <Action icon={Siren} variant="urgent" label={t("sosSend")} disabled={queue.busy || queue.warning}
      onPress={() => { form.handleSubmit().catch(() => { report("sosStorage"); }); }} />
    {media ? <>
      <Text className="font-sans text-base text-fg">{t("sosPhotoIncluded")}</Text>
      <Action icon={Trash2} variant="secondary" label={t("sosPhotoRemove")} onPress={() => { attach(); }} />
    </> : <RecoveryBoundary locale={locale}>
      <Photo key={version} client={client} scope={scope} locale={locale} incident={incident} attach={attach} />
    </RecoveryBoundary>}
  </View>;
}
