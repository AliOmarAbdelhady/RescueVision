import { createContext, useEffect, useState } from "react";
import { AccessibilityInfo, Image, Platform, Modal, Pressable, ScrollView, Switch, Text, View } from "react-native";
import { Check, Image as Scene, Layers, Moon, Orbit, Sun, type LucideIcon } from "lucide-react-native";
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
interface Appearance { light: boolean; still?: boolean; solid?: boolean; plain?: boolean }
const defaults: Appearance = { light: false };
const key = "rescuevision.appearance";

// The native stack owns the status bar on iOS. Report the actual backdrop
// behind it, including the dimming layer when the settings sheet opens.
export const StatusBackdrop = createContext<((light: boolean) => void) | null>(null);

export function decodeAppearance(value: string | null): Appearance {
  const [mode, version, ...flags] = (value ?? "").split(".");
  const result: Appearance = { light: mode === "light" };
  if (version === "v2") {
    if (flags.includes("still")) result.still = true;
    if (flags.includes("solid")) result.solid = true;
    if (flags.includes("plain")) result.plain = true;
  }
  return result;
}

export function encodeAppearance(value: Appearance) {
  return [value.light ? "light" : "dark", "v2", value.still && "still", value.solid && "solid", value.plain && "plain"]
    .filter(Boolean).join(".");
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
    SecureStore.setItemAsync(key, encodeAppearance(next))
      .then(() => { setBusy(false); })
      .catch(() => { setFailed(true); setBusy(false); });
  }
  const systemSolid = solid || contrast;
  return {
    appearance, busy, failed, select, systemSolid, systemReduced: reduced,
    reduced: reduced || Boolean(appearance.still),
    opaque: systemSolid || Boolean(appearance.solid),
    scenesOff: systemSolid || Boolean(appearance.plain),
  };
}

export function fieldTheme(locale: Locale, light: boolean) {
  if (locale.dir === "rtl") return light ? "flex-1 field-arabic theme-light" : "flex-1 field-arabic";
  return light ? "flex-1 field-latin theme-light" : "flex-1 field-latin";
}

export function WallpaperField({ wallpaper, reduced, opaque, light }: { wallpaper: Wallpaper; light: boolean; reduced: boolean; opaque: boolean }) {
  const surface = useNativeVariable("--rs-surface");
  const clear = useNativeVariable("--field-clear");
  if (opaque) return <View pointerEvents="none" className="absolute inset-0 bg-surface" />;
  return <View key={wallpaper} pointerEvents="none" className="absolute inset-0 bg-surface">
    <PhotoLayer className="absolute inset-0" entering={reduced ? undefined : FadeIn}><Image accessible={false} source={photographs[wallpaper]} resizeMode="cover"
      className={light ? "absolute inset-0 block-full inline-full opacity-85" : "absolute inset-0 block-full inline-full opacity-30"} /></PhotoLayer>
    <View className="absolute inset-0 opacity-50"><Survey /></View>
    {typeof surface === "string" && typeof clear === "string" &&
      <>
        <Scrim start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} colors={[clear, clear, surface]}
          className={light ? "absolute inset-0 opacity-35" : "absolute inset-0"} />
        <Scrim colors={[surface, surface, clear]} locations={[0, 0.45, 1]} className="block-24" />
      </>}
  </View>;
}

type Settings = ReturnType<typeof useAppearance> & { locale: Locale; visible: boolean; close: () => void };

function Preference({ icon: Icon, label, enabled, disabled, change }: {
  icon: LucideIcon; label: string; enabled: boolean; disabled: boolean; change: (next: boolean) => void;
}) {
  const accent = useNativeVariable("--rs-accent");
  const inactive = useNativeVariable("--rs-field-edge");
  const thumb = useNativeVariable(enabled ? "--rs-surface" : "--rs-fg-muted");
  const ink = typeof accent === "string" ? accent : undefined;
  return <View className="min-block-14 flex-row items-center px-3">
    <Pressable accessible={false} disabled={disabled} onPress={() => { change(!enabled); }}
      className="min-block-14 flex-1 flex-row items-center gap-3 py-2 pe-3 active:opacity-60">
      <Icon accessible={false} color={ink} />
      <Text accessible={false} className="flex-1 font-sans text-base font-medium text-fg">{label}</Text>
    </Pressable>
    <View className="min-block-14 justify-center">
      <Switch accessibilityLabel={label} disabled={disabled} value={enabled} onValueChange={change}
        thumbColor={Platform.OS === "android" && typeof thumb === "string" ? thumb : undefined}
        trackColor={{ true: ink, false: typeof inactive === "string" ? inactive : undefined }} />
    </View>
  </View>;
}

export function AppearanceSettings({ locale, visible, close, appearance, busy, failed, reduced, opaque, select,
  systemSolid, systemReduced, scenesOff }: Settings) {
  const { t } = locale;
  const inverse = useNativeVariable("--rs-surface");
  const ink = useNativeVariable("--rs-fg");
  const tint = typeof inverse === "string" ? inverse : undefined;
  const foreground = typeof ink === "string" ? ink : undefined;
  return <Modal transparent visible={visible} animationType={reduced ? "none" : "fade"} onRequestClose={close}>
    <View className={fieldTheme(locale, appearance.light)}>
      <SafeAreaView className="flex-1 justify-end bg-brand-night/60 p-3">
        <View className="max-block-full overflow-hidden rounded-xl">
        <Material rtl={locale.dir === "rtl"} light={appearance.light} reduced={reduced} opaque={opaque} instrument />
        <ScrollView className="shrink" contentContainerClassName="px-5">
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
                    ? "min-block-14 flex-1 flex-row items-center justify-center gap-2 rounded-lg border border-accent bg-accent p-3 active:opacity-75"
                    : "min-block-14 flex-1 flex-row items-center justify-center gap-2 rounded-lg border border-border bg-surface-raised p-3 active:opacity-75"}>
                  <Icon color={selected ? tint : foreground} />
                  <Text className={selected
                    ? "shrink text-center font-sans text-base font-semibold text-surface"
                    : "shrink text-center font-sans text-base font-semibold text-fg"}>{label}</Text>
                </Pressable>;
              })}
            </View>
            <View className="gap-1 rounded-xl border border-border bg-surface-raised">
              <Preference icon={Scene} label={t("fieldScenes")} enabled={!scenesOff}
                disabled={busy || systemSolid} change={on => { select({ ...appearance, plain: !on }); }} />
              <Preference icon={Layers} label={t("fieldGlass")} enabled={!opaque}
                disabled={busy || systemSolid} change={on => { select({ ...appearance, solid: !on }); }} />
              <Preference icon={Orbit} label={t("fieldMotion")} enabled={!reduced}
                disabled={busy || systemReduced} change={on => { select({ ...appearance, still: !on }); }} />
            </View>
            {(systemSolid || systemReduced) &&
              <Text className="font-sans text-sm text-fg-muted">{t("fieldSystemPreference")}</Text>}
            {failed && <Text accessibilityRole="alert" className="font-sans text-base text-severity-high">{t("appearanceSaveFailed")}</Text>}
          </View>
        </ScrollView>
        <View className="border-bs border-border p-4">
          <Action icon={Check} label={t("closeSettings")} onPress={close} />
        </View>
        </View>
      </SafeAreaView>
    </View>
  </Modal>;
}
