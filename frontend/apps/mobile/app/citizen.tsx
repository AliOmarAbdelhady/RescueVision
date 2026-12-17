import { randomUUID } from "expo-crypto";
import { deviceQueue } from "../src/services/outbox";
import { router } from "expo-router";
import { useLocales } from "expo-localization";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text } from "react-native";
import { citizenSession, citizenStore } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { Citizen } from "../src/features/auth/citizen";
import { credentials, origin } from "../src/services/credentials";

const local = citizenStore(credentials("citizen"), deviceQueue, randomUUID);
const session = origin && citizenSession(origin, local);

export default function CitizenRoute() {
  const locale = language(useLocales()[0].languageTag);
  return <SafeAreaView className="flex-1 bg-surface">
    {session ? <Citizen local={local} session={session} locale={locale} leave={() => { router.replace("/"); }} /> :
      <Text accessibilityRole="alert" className="text-fg">{locale.t("setupMissing")}</Text>}
  </SafeAreaView>;
}
