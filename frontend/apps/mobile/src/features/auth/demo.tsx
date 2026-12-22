import { Ambulance, Flame, LifeBuoy, Siren } from "lucide-react-native";
import { useState } from "react";
import { Text, View } from "react-native";
import { ApiError, demoCrew, demoSession, type DemoPerson } from "@rescuevision/api";
import { Action } from "@rescuevision/ui/native";
import type { language } from "@rescuevision/i18n";
import { apiRoot } from "../services";

const icons = { ambulance: Ambulance, rescue: Flame, patrol: Siren, citizen: LifeBuoy };

// Replaces the password form in the demo build. Everyone here is fictional.
export function DemoCrew({ locale, enter, citizen }: {
  locale: ReturnType<typeof language>; enter: (session: unknown) => Promise<void>; citizen?: () => void;
}) {
  const { t } = locale;
  const [busy, choose] = useState<DemoPerson>();
  const [problem, report] = useState<ApiError>();
  async function open(person: DemoPerson) {
    if (person === "citizen") { citizen?.(); return; }
    if (!apiRoot) return;
    choose(person);
    report(undefined);
    try { await enter(await demoSession(apiRoot, person, "MOBILE")); }
    catch (error) { report(error instanceof ApiError ? error : new ApiError(0)); }
    finally { choose(undefined); }
  }
  return <View className="gap-3">
    <Text className="font-sans text-base text-fg-muted">{t("demoFieldHint")}</Text>
    {problem && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(problem.key)}</Text>}
    {demoCrew.map(person => <Action key={person} icon={icons[person]} variant={person === "ambulance" ? "primary" : "secondary"}
      disabled={Boolean(busy)} label={t(busy === person ? "loading" : `demo.${person}`)}
      onPress={() => { open(person).catch(() => { report(new ApiError(0)); }); }} />)}
  </View>;
}
