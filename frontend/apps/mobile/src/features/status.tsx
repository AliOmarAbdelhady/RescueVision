import { RefreshCw } from "lucide-react-native";
import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { ApiError } from "@rescuevision/api";
import { moment, type language } from "@rescuevision/i18n";
import { Action, Bone, Skeleton } from "@rescuevision/ui/native";

type Locale = ReturnType<typeof language>;
interface Query { isFetchingNextPage?: boolean; isPending: boolean; isFetching: boolean; error: Error | null; dataUpdatedAt: number; refetch: () => Promise<unknown> }

const denials: readonly number[] = [401, 403, 404];
// Refetch failures already surface through query.error; keep only the catalogued key for diagnostics.
export const report = (error: unknown) => { console.error(error instanceof ApiError ? error.key : "errors.unknown"); };
export const message = (locale: Locale, error: unknown) => locale.t(error instanceof ApiError ? error.key : "errors.unknown");

const row = "flex-row flex-wrap items-center justify-between gap-x-3";
const idle = () => undefined;

export function StatusGhost({ locale: { t } }: { locale: Locale }) {
  return <View className={row}><Bone size="md" type="font-sans text-sm" /><Action icon={RefreshCw} variant="quiet" disabled label={t("refresh")} onPress={idle} /></View>;
}

// The first answer is on its way: this row with an unknown time, and under it `pending`, the shape of the answer.
export function Status({ locale, query, pending, tight }: { pending?: ReactNode; tight?: boolean; locale: Locale; query: Query }) {
  const { t } = locale;
  if (query.isPending && !query.error && !query.dataUpdatedAt) return query.isFetching ? <Skeleton label={t("loading")}>
    <View className={tight ? "gap-2" : "gap-3"}>
      <StatusGhost locale={locale} />
      {pending}
    </View>
  </Skeleton> : null;
  const denied = query.error instanceof ApiError && denials.includes(query.error.status);
  const stamp = t("updated").replace("{time}", moment(locale, query.dataUpdatedAt));
  return <View className={row}>
    {query.isFetchingNextPage && !query.error && <Skeleton label={t("loading")}><Bone size="sm" type="font-sans text-sm" /></Skeleton>}
    {query.dataUpdatedAt > 0 && !denied && <Text className="font-sans text-sm text-fg-muted">{stamp}</Text>}
    {query.error && <Text accessibilityRole="alert" className="shrink font-sans text-base font-medium text-severity-high">
      {query.dataUpdatedAt > 0 && !denied ? t("stale") + " " : ""}{message(locale, query.error)}
    </Text>}
    <Action icon={RefreshCw} variant="quiet" disabled={query.isFetching} label={t(query.error ? "retry" : "refresh")}
      onPress={() => { query.refetch().catch(report); }} />
  </View>;
}
