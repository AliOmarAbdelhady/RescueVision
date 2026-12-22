import { RefreshCw } from "lucide-react-native";
import { Text, View } from "react-native";
import { ApiError } from "@rescuevision/api";
import { moment, type language } from "@rescuevision/i18n";
import { Action, Skeleton, type FieldShape } from "@rescuevision/ui/native";

type Locale = ReturnType<typeof language>;
interface Query { isFetchingNextPage?: boolean; isPending: boolean; isFetching: boolean; error: Error | null; dataUpdatedAt: number; refetch: () => Promise<unknown> }

const denials: readonly number[] = [401, 403, 404];
// Refetch failures already surface through query.error; keep only the catalogued key for diagnostics.
export const report = (error: unknown) => { console.error(error instanceof ApiError ? error.key : "errors.unknown"); };
export const message = (locale: Locale, error: unknown) => locale.t(error instanceof ApiError ? error.key : "errors.unknown");

export function Loading({ locale, shape }: { locale: Locale; shape?: FieldShape }) {
  return <Skeleton label={locale.t("loading")} hint={shape === "demo" ? locale.t("demoFieldHint") : undefined} shape={shape} />;
}

export function Status({ locale, query, shape }: { shape?: FieldShape; locale: Locale; query: Query }) {
  const { t } = locale;
  if (query.isPending && !query.error && !query.dataUpdatedAt) return query.isFetching ? <Loading locale={locale} shape={shape} /> : null;
  const denied = query.error instanceof ApiError && denials.includes(query.error.status);
  const stamp = t("updated").replace("{time}", moment(locale, query.dataUpdatedAt));
  return <View className="flex-row flex-wrap items-center justify-between gap-x-3">
    {query.isFetchingNextPage && !query.error && <Loading locale={locale} shape="line" />}
    {query.dataUpdatedAt > 0 && !denied && <Text className="font-sans text-sm text-fg-muted">{stamp}</Text>}
    {query.error && <Text accessibilityRole="alert" className="shrink font-sans text-base font-medium text-severity-high">
      {query.dataUpdatedAt > 0 && !denied ? t("stale") + " " : ""}{message(locale, query.error)}
    </Text>}
    <Action icon={RefreshCw} variant="quiet" disabled={query.isFetching} label={t(query.error ? "retry" : "refresh")}
      onPress={() => { query.refetch().catch(report); }} />
  </View>;
}
