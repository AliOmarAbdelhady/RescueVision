import { useState } from "react";
import { randomUUID } from "expo-crypto";
import { deviceQueue } from "../src/services/outbox";
import { router } from "expo-router";
import { useLocales } from "expo-localization";
import { FieldShell } from "../src/field-shell";
import { citizenSession, citizenStore } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { Citizen } from "../src/features/auth/citizen";
import { credentials, origin } from "../src/services/credentials";

const local = citizenStore(credentials("citizen"), deviceQueue, randomUUID);
const session = origin && citizenSession(origin, local);

export default function CitizenRoute() {
  const locale = language(useLocales()[0].languageTag);
  const [selected, setSelected] = useState<typeof locale>();
  return <FieldShell citizen locale={selected ?? locale}>
    {session ? <Citizen onLocaleChange={setSelected} local={local} session={session} locale={locale} leave={() => { router.replace("/"); }} /> : null}
  </FieldShell>;
}
