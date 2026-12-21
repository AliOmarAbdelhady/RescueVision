import { Bell, ClipboardList, ListChecks, Siren, UserRound, type LucideIcon } from "lucide-react-native";
import { useContext } from "react";
import { I18nManager, Pressable, Text, View } from "react-native";
import { useNativeVariable } from "react-native-css/native";
import { PanelScene } from "@rescuevision/ui/native";
import type { language } from "@rescuevision/i18n";

function Jump({ icon: Icon, label, short, hint, activate, urgent = false }: {
  icon: LucideIcon; label: string; short?: string; hint?: string; activate: () => void; urgent?: boolean;
}) {
  const tint = useNativeVariable(urgent ? "--rs-severity-critical" : "--rs-accent");
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPress={activate}
    className={urgent
      ? "min-block-12 min-inline-12 flex-1 items-center justify-center gap-1 rounded-xl bg-severity-critical/10 px-1 py-2 active:opacity-60"
      : "min-block-12 min-inline-12 flex-1 items-center justify-center gap-1 rounded-xl px-1 py-2 active:bg-accent/10"}>
    <Icon accessible={false} color={typeof tint === "string" ? tint : undefined} />
    <Text className={urgent
      ? "text-center font-sans text-sm font-semibold text-severity-critical"
      : "text-center font-sans text-sm font-medium text-fg"}>{short ?? label}</Text>
  </Pressable>;
}

export function FieldNavigation({ locale, sos, cases, jump }: {
  locale: ReturnType<typeof language>; sos: boolean; cases: boolean;
  jump: (target: "start" | "cases" | "missions" | "inbox") => void;
}) {
  const { t } = locale;
  const scene = useContext(PanelScene);
  const reverse = (locale.dir === "rtl") !== I18nManager.isRTL;
  return <View className="mx-3 overflow-hidden rounded-xl">
    {scene?.toolbar}
    <View className={reverse ? "flex-row-reverse gap-1 p-1" : "flex-row gap-1 p-1"}>
      {sos
        ? <Jump icon={Siren} label={t("backToSos")} hint={t("fieldTabSos")} urgent activate={() => { jump("start"); }} />
        : <Jump icon={UserRound} label={t("account")} activate={() => { jump("start"); }} />}
      {cases && <Jump icon={ClipboardList} label={t("cases")} short={t("fieldTabCases")} activate={() => { jump("cases"); }} />}
      <Jump icon={ListChecks} label={t("missions")} activate={() => { jump("missions"); }} />
      <Jump icon={Bell} label={t("fieldInbox")} activate={() => { jump("inbox"); }} />
    </View>
  </View>;
}
