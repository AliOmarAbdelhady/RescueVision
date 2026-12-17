import "../theme.css";
import { Slot } from "expo-router";
import { useLocales } from "expo-localization";
import { RecoveryBoundary } from "@rescuevision/ui/native";
import { language } from "@rescuevision/i18n";

export default function Layout() {
  return <RecoveryBoundary locale={language(useLocales()[0].languageTag)}><Slot /></RecoveryBoundary>;
}
