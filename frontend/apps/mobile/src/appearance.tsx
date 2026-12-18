import { useEffect, useState } from "react";
import { AccessibilityInfo, Image, Platform, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { Moon, Sun } from "lucide-react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { styled, useNativeVariable } from "react-native-css/native";
import { LinearGradient } from "expo-linear-gradient";
import * as SecureStore from "expo-secure-store";
import { Action } from "@rescuevision/ui/native";
import type { language } from "@rescuevision/i18n";
import { Material } from "./material";
import { Survey } from "./survey";
import police from "../police.jpg";
import ems from "../ems.jpg";
import fire from "../fire.jpg";
import government from "../government.jpg";

import helicopter from "../helicopter.jpg";
import drone from "../drone.jpg";
import marine from "../marine.jpg";
import mountains from "../mountains.jpg";

const PhotoLayer = styled(Animated.View);
const Scrim = styled(LinearGradient);

type Locale = ReturnType<typeof language>;
const photographs = { government, police, ems, fire, helicopter, drone, marine, mountains };
export type Wallpaper = keyof typeof photographs;
interface Appearance { light: boolean }
const defaults = { light: false };
const key = "rescuevision.appearance";

export function decodeAppearance(value: string | null): Appearance {
  return { light: value?.split(".")[0] === "light" };
}

export function useAppearance() {
  const [appearance, setAppearance] = useState(defaults);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [solid, setSolid] = useState(true);
  const [contrast, setContrast] = useState(true);
  useEffect(() => {
    let active = true;
    const ios = Platform.OS === "ios";
    const transparency = AccessibilityInfo.addEventListener("reduceTransparencyChanged", setSolid);
    const stronger = AccessibilityInfo.addEventListener(ios ? "darkerSystemColorsChanged" : "highTextContrastChanged", setContrast);
    AccessibilityInfo.isReduceTransparencyEnabled().then(value => {
      if (active) setSolid(value);
    }).catch(() => { if (active) setSolid(true); });
    const preference = ios ? AccessibilityInfo.isDarkerSystemColorsEnabled() : AccessibilityInfo.isHighTextContrastEnabled();
    preference.then(value => { if (active) setContrast(value); }).catch(() => { if (active) setContrast(true); });
    return () => { active = false; transparency.remove(); stronger.remove(); };
  }, []);
  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(key).then(value => {
      if (active) { setAppearance(decodeAppearance(value)); setBusy(false); }
    }).catch(() => {
      if (active) { setFailed(true); setBusy(false); }
    });
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    AccessibilityInfo.isReduceMotionEnabled().then(enabled => {
      if (active) setReduced(enabled);
    }).catch(() => { if (active) setReduced(true); });
    return () => { active = false; subscription.remove(); };
  }, []);

  function select(next: Appearance) {
    if (busy) return;
    setAppearance(next);
    setBusy(true);
    setFailed(false);
    SecureStore.setItemAsync(key, next.light ? "light" : "dark")
      .then(() => { setBusy(false); })
      .catch(() => { setFailed(true); setBusy(false); });
  }
  return { appearance, busy, failed, reduced, opaque: solid || contrast, select };
}

export function fieldTheme(locale: Locale, light: boolean) {
  if (locale.dir === "rtl") return light ? "flex-1 field-arabic theme-light" : "flex-1 field-arabic";
  return light ? "flex-1 field-latin theme-light" : "flex-1 field-latin";
}

export function WallpaperField({ wallpaper, reduced, opaque, light }: { wallpaper: Wallpaper; light: boolean; reduced: boolean; opaque: boolean }) {
  const surface = useNativeVariable("--rs-surface");
  const clear = useNativeVariable("--color-transparent");
  if (opaque) return <View pointerEvents="none" className="absolute inset-0 bg-surface" />;
  return <View key={wallpaper} pointerEvents="none" className="absolute inset-0 bg-surface">
    <PhotoLayer className="absolute inset-0" entering={reduced ? undefined : FadeIn}><Image accessible={false} source={photographs[wallpaper]} resizeMode="cover"
      className={light ? "absolute inset-0 block-full inline-full opacity-85" : "absolute inset-0 block-full inline-full opacity-30"} /></PhotoLayer>
    <View className="absolute inset-0 opacity-50"><Survey /></View>
    {typeof surface === "string" && typeof clear === "string" &&
      <>
        <Scrim start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} colors={[clear, clear, surface]}
          className={light ? "absolute inset-0 opacity-35" : "absolute inset-0"} />
        <Scrim colors={[surface, clear]} className="block-24" />
      </>}
  </View>;
}

type Settings = ReturnType<typeof useAppearance> & { locale: Locale; visible: boolean; close: () => void };

export function AppearanceSettings({ locale, visible, close, appearance, busy, failed, reduced, opaque, select }: Settings) {
  const { t } = locale;
  const accent = useNativeVariable("--rs-accent");
  const ink = useNativeVariable("--rs-fg");
  const tint = typeof accent === "string" ? accent : undefined;
  const foreground = typeof ink === "string" ? ink : undefined;
  return <Modal transparent visible={visible} animationType={reduced ? "none" : "fade"} onRequestClose={close}>
    <View className={fieldTheme(locale, appearance.light)}>
      <SafeAreaView className="flex-1 justify-end bg-brand-night/60 p-3">
        <View className="max-block-full overflow-hidden rounded-xl">
        <Material rtl={locale.dir === "rtl"} light={appearance.light} reduced={reduced} opaque={opaque} instrument />
        <ScrollView className="shrink px-5">
          <View className="gap-5 py-6">
            <Text accessibilityRole="header" className="font-sans text-3xl font-semibold text-fg">{t("appearanceSettings")}</Text>
            <View accessibilityRole="radiogroup" className="flex-row gap-2">
              {[false, true].map(light => {
                const selected = light === appearance.light;
                const Icon = light ? Sun : Moon;
                const label = t(light ? "lightMode" : "darkMode");
                return <Pressable key={String(light)} accessibilityRole="radio" accessibilityLabel={label}
                  accessibilityState={{ checked: selected, disabled: busy }} disabled={busy}
                  onPress={() => { select({ ...appearance, light }); }}
                  className={selected
                    ? "min-block-12 flex-1 flex-row items-center justify-center gap-2 rounded-lg border border-gold/60 bg-field p-3 active:opacity-75"
                    : "min-block-12 flex-1 flex-row items-center justify-center gap-2 rounded-lg border border-border bg-surface-raised p-3 active:opacity-75"}>
                  <Icon color={selected ? tint : foreground} />
                  <Text className="shrink text-center font-sans text-base font-semibold text-fg">{label}</Text>
                </Pressable>;
              })}
            </View>
            {failed && <Text accessibilityRole="alert" className="font-sans text-base text-severity-high">{t("appearanceSaveFailed")}</Text>}
          </View>
        </ScrollView>
        <View className="border-bs border-border p-4">
          <Action label={t("closeSettings")} onPress={close} />
        </View>
        </View>
      </SafeAreaView>
    </View>
  </Modal>;
}
