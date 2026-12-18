import { Bell, ClipboardList, ListChecks, Siren, UserRound, type LucideIcon } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";
import { useNativeVariable } from "react-native-css/native";
import type { language } from "@rescuevision/i18n";

function Jump({ icon: Icon, label, activate, urgent = false }: {
  icon: LucideIcon; label: string; activate: () => void; urgent?: boolean;
}) {
  const tint = useNativeVariable(urgent ? "--rs-severity-critical" : "--rs-gold");
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={activate}
    className={urgent
      ? "min-block-12 flex-row items-center justify-center gap-2 rounded-lg border border-severity-critical bg-field px-3 active:opacity-60"
      : "min-block-12 flex-1 items-center justify-center gap-1 rounded-lg bg-field px-1 py-2 active:opacity-60"}>
    <Icon color={typeof tint === "string" ? tint : undefined} />
    <Text className="shrink text-center font-sans text-sm font-medium text-fg">{label}</Text>
  </Pressable>;
}

export function FieldNavigation({ locale, sos, cases, jump }: {
  locale: ReturnType<typeof language>; sos: boolean; cases: boolean;
  jump: (target: "start" | "cases" | "missions" | "inbox") => void;
}) {
  const { t } = locale;
  return <View className="gap-2 border-be border-border bg-glass px-3 py-2">
    {sos && <Jump icon={Siren} label={t("backToSos")} urgent activate={() => { jump("start"); }} />}
    <View className="flex-row gap-1">
      {!sos && <Jump icon={UserRound} label={t("account")} activate={() => { jump("start"); }} />}
      {cases && <Jump icon={ClipboardList} label={t("cases")} activate={() => { jump("cases"); }} />}
      <Jump icon={ListChecks} label={t("missions")} activate={() => { jump("missions"); }} />
      <Jump icon={Bell} label={t("fieldInbox")} activate={() => { jump("inbox"); }} />
    </View>
  </View>;
}
