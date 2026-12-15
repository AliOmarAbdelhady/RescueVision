import { useLocales } from "expo-localization";
import { Text, View } from "react-native";
import { language } from "@rescuevision/i18n";

export default function Home() {
  const { t } = language(useLocales()[0].languageTag);
  return (
    <View>
      <Text accessibilityRole="header">{t("appName")}</Text>
    </View>
  );
}
