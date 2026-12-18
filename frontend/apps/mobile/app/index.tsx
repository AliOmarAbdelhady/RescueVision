import { useMemo } from "react";
import { Unlock } from "../src/features/auth/biometric";
import { citizenCredentials, staffCredentials } from "../src/services/credentials";
import { router } from "expo-router";
import { useLocales } from "expo-localization";
import { FieldShell } from "../src/field-shell";
import { language } from "@rescuevision/i18n";
import { Staff } from "../src/features/auth/staff";
import { staff } from "../src/services/staff";

async function start() {
  if (await staffCredentials.present() || !await citizenCredentials.locked()) return false;
  router.replace("/citizen");
  return true;
}

export default function Home() {
  const tag = useLocales()[0].languageTag;
  const locale = useMemo(() => language(tag), [tag]);
  return (
    <FieldShell locale={locale}>
      {staff ? <Unlock start={start} locale={locale} store={staffCredentials}><Staff store={staffCredentials} citizen={() => { router.replace("/citizen"); }} locale={locale} session={staff} /></Unlock> : null}
    </FieldShell>
  );
}
