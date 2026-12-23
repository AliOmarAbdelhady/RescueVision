import { PanelScene, SkeletonPreferences } from "@rescuevision/ui/native";
import { useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { I18nManager, Image, Pressable, ScrollView, Text, View } from "react-native";
import { CodeMotion } from "./code-motion";
import { Band, Filigree } from "./filigree";
import { Dial, Material } from "./material";
import Animated, { FadeIn, Keyframe } from "react-native-reanimated";
import { styled, VariableContextProvider, useNativeVariable } from "react-native-css/native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { language } from "@rescuevision/i18n";
import { Settings2 } from "lucide-react-native";
import { AgencyScene } from "./features/agency-scene";
import { UpdateNotice } from "./features/update";
import { type Wallpaper, AppearanceSettings, fieldTheme, StatusBackdrop, useAppearance, WallpaperField } from "./appearance";
import iris from "../iris.png";

const Aperture = styled(Animated.View);
function useDuration(name: string) {
  const token = useNativeVariable(name);
  const milliseconds = typeof token === "string" ? Number.parseFloat(token) : token;
  return typeof milliseconds === "number" && Number.isFinite(milliseconds) ? milliseconds : 0;
}

// A single pass leaves no idle work in virtualized rows.
function light(rtl: boolean, press: number, enter: number) {
  return new Keyframe({
    0: { opacity: 0, transform: [{ translateX: rtl ? "200%" : "-100%" }] },
    50: { opacity: 1 },
    100: { opacity: 0, transform: [{ translateX: rtl ? "-100%" : "200%" }] },
  }).delay(press).duration(enter * 4);
}

// Keep the animation runtime in the field shell, outside standalone controls and forms.
function LoadingLight({ children, fill, continued }: { children?: ReactNode; fill?: boolean; continued?: boolean }) {
  const { opaque, reduced, rtl } = useContext(SkeletonPreferences);
  const press = useDuration("--field-press");
  const enter = useDuration("--field-enter");
  return <Aperture className={fill ? "flex-1" : undefined} entering={press && !continued ? FadeIn.delay(press).duration(reduced ? 0 : press) : undefined}>
    {children}
    {!opaque && !reduced && enter > 0 && <Aperture entering={light(rtl, press, enter)}
      className="absolute inset-y-0 inline-1/2"><Band /></Aperture>}
  </Aperture>;
}

function focus() {
  return new Keyframe({
    0: { transform: [{ translateX: 0 }, { scale: 1 }] },
    24: { transform: [{ translateX: 2 }, { scale: 0.95 }] },
    68: { transform: [{ translateX: -2 }, { scale: 0.98 }] },
    100: { transform: [{ translateX: 0 }, { scale: 1 }] },
  }).duration(1400);
}

function SettingsButton({ label, open }: { label: string; open: () => void }) {
  const ink = useNativeVariable("--rs-accent");
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={open}
    className="min-block-14 min-inline-14 items-center justify-center rounded-full border border-accent/30 bg-field/80 active:opacity-60">
    <Settings2 color={typeof ink === "string" ? ink : undefined} />
  </Pressable>;
}

type Locale = ReturnType<typeof language>;

function useColor(name: string) {
  const value = useNativeVariable(name);
  return typeof value === "string" ? value : undefined;
}

// Native CSS subscribes to inherited values only when they exist on first render.
// Publish the default palette above the light override so forms can switch in place.
function FieldPalette({ children }: { children: ReactNode }) {
  const colors = {
    "--rs-surface": useColor("--rs-surface"),
    "--rs-surface-raised": useColor("--rs-surface-raised"),
    "--rs-fg": useColor("--rs-fg"),
    "--rs-fg-muted": useColor("--rs-fg-muted"),
    "--rs-border": useColor("--rs-border"),
    "--rs-accent": useColor("--rs-accent"),
    "--rs-wordmark": useColor("--rs-wordmark"),
    "--rs-gold": useColor("--rs-gold"),
    "--rs-glass": useColor("--rs-glass"),
    "--rs-field": useColor("--rs-field"),
    "--rs-field-edge": useColor("--rs-field-edge"),
    "--rs-severity-critical": useColor("--rs-severity-critical"),
    "--rs-severity-high": useColor("--rs-severity-high"),
    "--rs-severity-moderate": useColor("--rs-severity-moderate"),
    "--rs-severity-low": useColor("--rs-severity-low"),
    "--rs-severity-info": useColor("--rs-severity-info"),
    "--rs-status-ok": useColor("--rs-status-ok"),
  };
  return <VariableContextProvider value={colors}>{children}</VariableContextProvider>;
}

export function FieldShell({ locale, children, citizen }: { locale: Locale; children: ReactNode; citizen?: boolean }) {
  const settings = useAppearance();
  const material = { rtl: locale.dir === "rtl", light: settings.appearance.light, reduced: settings.reduced, opaque: settings.opaque };
  const dial = !settings.opaque && <Dial reduced />;
  const [agency, setAgency] = useState<Wallpaper>();
  const scene = agency ?? (citizen ? "marine" : undefined) ?? (settings.appearance.light ? "mountains" : "helicopter");
  const [visible, setVisible] = useState(false);
  const report = useContext(StatusBackdrop);
  useLayoutEffect(() => { report?.(settings.appearance.light && !visible); }, [report, settings.appearance.light, visible]);
  const reverse = (locale.dir === "rtl") !== I18nManager.isRTL;
  return <FieldPalette><View className={fieldTheme(locale, settings.appearance.light)}>
    <WallpaperField light={settings.appearance.light} reduced={settings.reduced} opaque={settings.scenesOff} wallpaper={scene} />
    <AppearanceSettings {...settings} visible={visible} locale={locale} close={() => { setVisible(false); }} />
    <SafeAreaView edges={["top", "left", "right"]} className="flex-1">
      <View className="mx-3 my-2 overflow-hidden rounded-xl">
        <Material {...material} />
        <View className={reverse
          ? "flex-row-reverse items-center gap-2 px-3 py-2"
          : "flex-row items-center gap-2 px-3 py-2"}>
          <View className="block-11 inline-11 items-center justify-center">
            {!settings.opaque && <Dial reduced={settings.reduced} />}
            <Aperture key={scene + String(settings.reduced)} entering={settings.reduced ? undefined : focus()}>
              <Image accessible={false} source={iris} resizeMode="contain" className="block-9 inline-9" />
            </Aperture>
          </View>
          <Text accessibilityRole="header" accessibilityLabel={locale.t("appName")} className="flex-1 font-display text-xl font-bold uppercase text-fg">
            {locale.t("brandFirst")}<Text className="text-wordmark">{locale.t("brandSecond")}</Text>
          </Text>
          <SettingsButton label={locale.t("appearanceSettings")} open={() => { setVisible(true); }} />
        </View>
      </View>
      <UpdateNotice locale={locale} />
      <SkeletonPreferences.Provider value={{ ...material, Effect: LoadingLight, Motion: CodeMotion }}>
      <PanelScene.Provider value={{
        identity: <Material {...material} instrument />, dial, toolbar: <Material {...material} />,
        decorations: {
          relief: !settings.scenesOff && <Filigree motif="relief" reverse={reverse} />,
          reports: !settings.scenesOff && <Filigree motif="reports" reverse={reverse} />,
          signals: !settings.scenesOff && <Filigree motif="signals" reverse={reverse} />,
          routes: !settings.scenesOff && <Filigree motif="routes" reverse={reverse} />,
        },
      }}>
      <AgencyScene.Provider value={setAgency}>{children ?? <ScrollView className="flex-1">
        <View className="gap-6 px-6 py-16">
          <View className="block-16 inline-16 items-center justify-center rounded-full border border-severity-high bg-surface">
            <View className="block-5 inline-1 rounded-full bg-severity-high" />
            <View className="mbs-1 block-1 inline-1 rounded-full bg-severity-high" />
          </View>
          <Text accessibilityRole="alert" className="font-sans text-xl font-semibold text-fg">
            {locale.t("setupMissing")}
          </Text>
        </View>
      </ScrollView>}</AgencyScene.Provider>
      </PanelScene.Provider>
      </SkeletonPreferences.Provider>
    </SafeAreaView>
  </View></FieldPalette>;
}
