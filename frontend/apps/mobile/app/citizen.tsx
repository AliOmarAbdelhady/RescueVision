import { Unlock } from "../src/features/auth/biometric";
import { useMemo, useState } from "react";
import { randomUUID } from "expo-crypto";
import { deviceQueue } from "../src/services/outbox";
import { router } from "expo-router";
import { useLocales } from "expo-localization";
import { FieldShell } from "../src/field-shell";
import { citizenSession, citizenStore } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { Citizen } from "../src/features/auth/citizen";
import { citizenCredentials, origin } from "../src/services/credentials";

const local = citizenStore(citizenCredentials, deviceQueue, randomUUID);
const session = origin && citizenSession(origin, local);

export default function CitizenRoute() {
  const tag = useLocales()[0].languageTag;
  const locale = useMemo(() => language(tag), [tag]);
  const [selected, setSelected] = useState<typeof locale>();
  return <FieldShell citizen locale={selected ?? locale}>
    {session ? <Unlock citizen locale={locale} store={citizenCredentials}><Citizen store={citizenCredentials} onLocaleChange={setSelected} local={local} session={session} locale={locale} leave={() => { router.replace("/"); }} /></Unlock> : null}
  </FieldShell>;
}
