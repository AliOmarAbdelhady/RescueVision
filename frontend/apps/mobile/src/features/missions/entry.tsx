import { FilePenLine, LocateFixed, MapPin, NotebookPen, Users, X } from "lucide-react-native";
import { useState } from "react";
import { Text } from "react-native";
import { useForm } from "@tanstack/react-form";
import { z } from "zod";
import { Action, Field } from "@rescuevision/ui/native";
import type { language } from "@rescuevision/i18n";
import type { AssistanceCase } from "@rescuevision/api";
import { decimal, locationFields } from "../measure";

const location = z.strictObject({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
const people = z.int().min(1).max(500);
const note = z.string().trim().min(1).max(1000);
export const entry = z.union([
  z.strictObject({ event_type: z.literal("PHOTO"), media_id: z.uuid() }),
  z.strictObject({ event_type: z.literal("NOTE"), note }),
  z.strictObject({ event_type: z.literal("LOCATION"), location }),
  z.strictObject({ people_count: people }),
  z.strictObject({ location, location_error_m: z.number().min(0.01).max(10000) }),
]);
export type Entry = z.infer<typeof entry>;
type Locale = ReturnType<typeof language>;
const entryIcons = { fieldNote: NotebookPen, fieldLocation: MapPin, fieldCorrectPoint: LocateFixed, fieldCorrectCount: Users };
const modes = ["fieldNote", "fieldLocation", "fieldCorrectPoint", "fieldCorrectCount"] as const;
type Mode = typeof modes[number];
const schema = locationFields.extend({ casePeople: decimal.pipe(people), fieldNoteText: note });
const fields = {
  fieldNote: ["fieldNoteText"], fieldLocation: ["latitude", "longitude"],
  fieldCorrectPoint: ["latitude", "longitude", "sosAccuracy"], fieldCorrectCount: ["casePeople"],
} as const;

export function EntrySummary({ item, locale }: { item: Entry; locale: Locale }) {
  const { t } = locale;
  if ("media_id" in item) return <Text className="font-sans text-base text-fg">{t("casePhotoEvent")} · {item.media_id}</Text>;
  if ("note" in item) return <Text className="font-sans text-base text-fg">{t("fieldNote")} · {item.note}</Text>;
  if ("people_count" in item) return <Text className="font-sans text-base text-fg">{t("fieldCorrectCount")} · {item.people_count.toLocaleString(locale.locale)}</Text>;
  const correction = "location_error_m" in item;
  const label = (correction ? t("sosPlace").replace("{error}", item.location_error_m.toLocaleString(locale.locale)) : t("zonePoint"))
    .replace("{lat}", String(item.location.lat)).replace("{lon}", String(item.location.lon));
  return <Text className="font-sans text-base text-fg">{t(correction ? "fieldCorrectPoint" : "fieldLocation")} · {label}</Text>;
}

export function CaseEntry({ locale, row, choose }: { locale: Locale; row: AssistanceCase; choose: (item: Entry) => void }) {
  const { t } = locale;
  const [mode, set] = useState<Mode>();
  const [invalid, warn] = useState(false);
  const [unchanged, same] = useState(false);
  const form = useForm({
    defaultValues: { latitude: "", longitude: "", sosAccuracy: "", fieldNoteText: "", casePeople: "" },
    onSubmit: ({ value }) => {
      if (!mode) return;
      if (fields[mode].some(name => !schema.shape[name].safeParse(value[name]).success)) { warn(true); return; }
      if (mode === "fieldNote") { choose({ event_type: "NOTE", note: value.fieldNoteText.trim() }); return; }
      if (mode === "fieldCorrectCount") {
        const people_count = schema.shape.casePeople.parse(value.casePeople);
        if (row.people_count === people_count) { same(true); return; }
        choose({ people_count }); return;
      }
      const lat = decimal.parse(value.latitude);
      const lon = decimal.parse(value.longitude);
      if (mode === "fieldLocation") { choose({ event_type: "LOCATION", location: { lat, lon } }); return; }
      const location_error_m = decimal.parse(value.sosAccuracy);
      if (row.location.lat === lat && row.location.lon === lon && row.location_error_m === location_error_m) { same(true); return; }
      choose({ location: { lat, lon }, location_error_m });
    },
  });
  if (!mode) return modes.map(key => <Action icon={entryIcons[key]} key={key} variant="secondary" label={t(key)} onPress={() => { set(key); }} />);
  return <>
    <Text className="font-sans text-base font-semibold text-accent">{t(mode)}</Text>
    {fields[mode].map(name => <form.Field key={name} name={name}>
      {field => <Field label={t(name)} value={field.state.value} maxLength={name === "fieldNoteText" ? 1000 : name === "casePeople" ? 3 : 24}
        error={invalid && !schema.shape[name].safeParse(field.state.value).success ? t("invalidField") : undefined}
        onChange={value => { field.handleChange(value); warn(false); same(false); }} />}
    </form.Field>)}
    {unchanged && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("caseUnchanged")}</Text>}
    <Action icon={FilePenLine} label={t("fieldReview")} onPress={() => { form.handleSubmit().catch(() => { warn(true); }); }} />
    <Action icon={X} label={t("cancel")} variant="secondary" onPress={() => { set(undefined); form.reset(); warn(false); same(false); }} />
  </>;
}
