import { router } from "expo-router";
import { useLocales } from "expo-localization";
import { FieldShell } from "../src/field-shell";
import { language } from "@rescuevision/i18n";
import { Staff } from "../src/features/auth/staff";
import { staff } from "../src/services/staff";

export default function Home() {
  const locale = language(useLocales()[0].languageTag);
  return (
    <FieldShell locale={locale}>
      {staff ? <Staff citizen={() => { router.replace("/citizen"); }} locale={locale} session={staff} /> : null}
    </FieldShell>
  );
}
