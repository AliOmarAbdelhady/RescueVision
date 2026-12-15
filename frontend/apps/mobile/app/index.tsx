import { router } from "expo-router";
import { useLocales } from "expo-localization";
import { Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { language } from "@rescuevision/i18n";
import { Staff } from "../src/features/auth/staff";
import { staff } from "../src/services/staff";

export default function Home() {
  const locale = language(useLocales()[0].languageTag);
  return (
    <SafeAreaView className="flex-1 bg-surface">
      <Text className="px-6 text-3xl text-fg" accessibilityRole="header">{locale.t("appName")}</Text>
      {staff ? <Staff citizen={() => { router.replace("/citizen"); }} locale={locale} session={staff} /> :
        <Text className="text-fg" accessibilityRole="alert">{locale.t("setupMissing")}</Text>}
    </SafeAreaView>
  );
}
