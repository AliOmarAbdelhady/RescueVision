import "../theme.css";
import { useState } from "react";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useLocales } from "expo-localization";
import { useFonts } from "expo-font";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { IBMPlexSansArabic_400Regular } from "@expo-google-fonts/ibm-plex-sans-arabic/400Regular";
import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono/500Medium";
import { Oswald_700Bold } from "@expo-google-fonts/oswald/700Bold";
import { RecoveryBoundary } from "@rescuevision/ui/native";
import { language } from "@rescuevision/i18n";
import { LaunchIntro } from "../src/launch-intro";
import { StatusBackdrop } from "../src/appearance";

// Keep the native splash up until the animated intro has drawn its matching first frame.
SplashScreen.preventAutoHideAsync().catch((cause: unknown) => { console.warn(cause); });

export default function Layout() {
  const locale = language(useLocales()[0].languageTag);
  const [loaded, error] = useFonts({
    Inter: Inter_400Regular,
    IBMPlexSansArabic: IBMPlexSansArabic_400Regular,
    JetBrainsMono: JetBrainsMono_500Medium,
    Oswald: Oswald_700Bold,
  });
  const [intro, setIntro] = useState(true);
  const [light, setLight] = useState(false);
  if (!loaded && !error) return null;
  return <RecoveryBoundary locale={locale}>
    <StatusBackdrop.Provider value={setLight}>
      <Stack screenOptions={{ headerShown: false, animation: "fade", statusBarStyle: !intro && light ? "dark" : "light" }} />
    </StatusBackdrop.Provider>
    {intro && <LaunchIntro locale={locale} done={() => { setIntro(false); }} />}
  </RecoveryBoundary>;
}
