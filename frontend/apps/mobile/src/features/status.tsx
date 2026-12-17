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

export function Status({ locale, query }: { locale: Locale; query: Query }) {
  const { t } = locale;
  if (query.isPending && !query.error) return <Text className="text-fg">{t("loading")}</Text>;
  const denied = query.error instanceof ApiError && denials.includes(query.error.status);
  const stamp = t("updated").replace("{time}", new Date(query.dataUpdatedAt).toLocaleString(locale.locale));
  return <View className="gap-2">
    {query.dataUpdatedAt > 0 && !denied && <Text className="text-fg-muted">{stamp}</Text>}
    {query.error && <Text accessibilityRole="alert" className="text-fg">
      {query.dataUpdatedAt > 0 && !denied ? t("stale") + " " : ""}{message(locale, query.error)}
    </Text>}
    <Action variant="secondary" disabled={query.isFetching} label={t(query.error ? "retry" : "refresh")}
      onPress={() => { query.refetch().catch(report); }} />
  </View>;
}
