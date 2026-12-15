import { router } from "expo-router";
import { useLocales } from "expo-localization";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text } from "react-native";
import { citizenSession } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { Citizen } from "../src/features/auth/citizen";
import { credentials, origin } from "../src/services/credentials";

const session = origin && citizenSession(origin, credentials("citizen"));

export default function CitizenRoute() {
  const locale = language(useLocales()[0].languageTag);
  return <SafeAreaView className="flex-1 bg-surface">
    {session ? <Citizen session={session} locale={locale} leave={() => { router.replace("/"); }} /> :
      <Text accessibilityRole="alert" className="text-fg">{locale.t("setupMissing")}</Text>}
  </SafeAreaView>;
}
