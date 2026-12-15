import { useLocales } from "expo-localization";
import { Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { language } from "@rescuevision/i18n";

export default function Home() {
  const { t } = language(useLocales()[0].languageTag);
  return (
    <SafeAreaView className="flex-1 items-center justify-center bg-surface p-6">
      <Text className="text-3xl text-fg" accessibilityRole="header">{t("appName")}</Text>
    </SafeAreaView>
  );
}
