import { Text, View } from "react-native";
import { ApiError } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action } from "@rescuevision/ui/native";

type Locale = ReturnType<typeof language>;
interface Query { isPending: boolean; isFetching: boolean; error: Error | null; dataUpdatedAt: number; refetch: () => Promise<unknown> }

const denials: readonly number[] = [401, 403, 404];
// Refetch failures already surface through query.error; keep only the catalogued key for diagnostics.
export const report = (error: unknown) => { console.error(error instanceof ApiError ? error.key : "errors.unknown"); };
export const message = (locale: Locale, error: unknown) => locale.t(error instanceof ApiError ? error.key : "errors.unknown");

export function Loading({ locale }: { locale: Locale }) {
  return <View className="gap-3 p-5" accessibilityLiveRegion="polite">
    <Text className="font-sans text-sm text-fg-muted">{locale.t("loading")}</Text>
    <View className="gap-2 motion-safe:animate-pulse">
      <View className="block-4 inline-1/2 rounded-md bg-border" />
      <View className="block-4 inline-3/4 rounded-md bg-border" />
    </View>
  </View>;
}

export function Status({ locale, query }: { locale: Locale; query: Query }) {
  const { t } = locale;
  if (query.isPending && !query.error) return <Loading locale={locale} />;
  const denied = query.error instanceof ApiError && denials.includes(query.error.status);
  const stamp = t("updated").replace("{time}", new Date(query.dataUpdatedAt).toLocaleString(locale.locale));
  return <View className="flex-row flex-wrap items-center gap-2 rounded-lg border border-border bg-glass p-2">
    {query.dataUpdatedAt > 0 && !denied && <Text className="min-inline-28 flex-1 font-sans text-sm text-fg-muted">{stamp}</Text>}
    {query.error && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">
      {query.dataUpdatedAt > 0 && !denied ? t("stale") + " " : ""}{message(locale, query.error)}
    </Text>}
    <View><Action variant="secondary" disabled={query.isFetching} label={t(query.error ? "retry" : "refresh")}
      onPress={() => { query.refetch().catch(report); }} /></View>
  </View>;
}
