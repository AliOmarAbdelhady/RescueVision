import { PanelScene } from "@rescuevision/ui/native";
import { useState, type ReactNode } from "react";
import { I18nManager, Image, Pressable, ScrollView, StatusBar, Text, View } from "react-native";
import { Dial, Material } from "./material";
import { useNativeVariable } from "react-native-css/native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { language } from "@rescuevision/i18n";
import { Settings2 } from "lucide-react-native";
import { AgencyScene } from "./features/agency-scene";
import { type Wallpaper, AppearanceSettings, fieldTheme, useAppearance, WallpaperField } from "./appearance";
import iris from "../iris.png";

function SettingsButton({ label, open }: { label: string; open: () => void }) {
  const ink = useNativeVariable("--rs-fg");
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={open}
    className="min-block-12 min-inline-12 items-center justify-center rounded-full bg-surface active:opacity-60">
    <Settings2 color={typeof ink === "string" ? ink : undefined} />
  </Pressable>;
}

type Locale = ReturnType<typeof language>;

export function FieldShell({ locale, children, citizen }: { locale: Locale; children: ReactNode; citizen?: boolean }) {
  const settings = useAppearance();
  const material = { rtl: locale.dir === "rtl", light: settings.appearance.light, reduced: settings.reduced, opaque: settings.opaque };
  const dial = !settings.opaque && <Dial reduced={settings.reduced} />;
  const [agency, setAgency] = useState<Wallpaper>();
  const scene = citizen ? "marine" : agency ?? (settings.appearance.light ? "mountains" : "helicopter");
  const [visible, setVisible] = useState(false);
  const reverse = (locale.dir === "rtl") !== I18nManager.isRTL;
  return <View className={fieldTheme(locale, settings.appearance.light)}>
    <StatusBar barStyle={settings.appearance.light ? "dark-content" : "light-content"} />
    <WallpaperField reduced={settings.reduced} opaque={settings.opaque} wallpaper={scene} />
    <AppearanceSettings {...settings} visible={visible} locale={locale} close={() => { setVisible(false); }} />
    <SafeAreaView className="flex-1">
      <View key={String(settings.appearance.light)} className="mx-3 my-2 overflow-hidden rounded-xl">
        <Material {...material} />
        <View className={reverse
          ? "flex-row-reverse items-center gap-2 px-3 py-2"
          : "flex-row items-center gap-2 px-3 py-2"}>
          <View className="block-11 inline-11 items-center justify-center">
            {dial}
            <Image accessible={false} source={iris} resizeMode="contain" className="block-9 inline-9" />
          </View>
          <Text accessibilityRole="header" accessibilityLabel={locale.t("appName")} className="flex-1 font-display text-xl font-bold uppercase text-fg">
            {locale.t("brandFirst")}<Text className="text-wordmark">{locale.t("brandSecond")}</Text>
          </Text>
          <SettingsButton label={locale.t("appearanceSettings")} open={() => { setVisible(true); }} />
        </View>
      </View>
      <PanelScene.Provider value={{ identity: <Material {...material} instrument />, dial }}>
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
    </SafeAreaView>
  </View>;
}
