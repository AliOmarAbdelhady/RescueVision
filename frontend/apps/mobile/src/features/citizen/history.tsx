import { useEffect, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CitizenSession, components } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action } from "@rescuevision/ui/native";
import { report, Status } from "../status";

type Locale = ReturnType<typeof language>;
type Row = components["schemas"]["HelpRequest"];
type Api = ReturnType<CitizenSession["requests"]>;
const states = {
  RECEIVED: "citizenReceived", VERIFYING: "citizenVerifying", VERIFIED: "citizenVerifiedRequest",
  DUPLICATE: "citizenDuplicate", REJECTED: "citizenRejected", CONVERTED: "citizenConverted",
} as const;

function Outcome({ row, locale }: { row: Row; locale: Locale }) {
  return <>
    <Text className="text-fg">{locale.t(states[row.status])}</Text>
    {row.status === "REJECTED" && <Text className="text-fg">{row.rejection_reason ?? locale.t("citizenNoReason")}</Text>}
  </>;
}

function Detail({ api, id, locale }: { api: Api; id: string; locale: Locale }) {
  const query = api.useRequest(id);
  return <>
    <Status query={query} locale={locale} />
    {query.isSuccess && <Outcome row={query.data} locale={locale} />}
  </>;
}

function Requests({ api, locale }: { api: Api; locale: Locale }) {
  const { t } = locale;
  const [selected, select] = useState<string>();
  const query = api.useRequests();
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : [];
  return <FlatList className="flex-1" data={rows} keyExtractor={row => row.id}
    ListHeaderComponent={<View className="gap-3">
      <Text accessibilityRole="header" className="text-2xl text-fg">{t("citizenRequests")}</Text>
      <Status locale={locale} query={query} />
      {query.isSuccess && !rows.length && <Text className="text-fg">{t("noRecords")}</Text>}
      {query.shifted && <Action label={t("firstPage")} disabled={query.isFetching}
        onPress={() => { select(undefined); query.restart().catch(report); }} />}
    </View>}
    renderItem={({ item }) => <View className="gap-3 py-4">
      <Text className="text-fg">{t(item.request_type)} · {new Date(item.created_at).toLocaleString(locale.locale)}</Text>
      <Text className="text-fg-muted">{item.id}</Text>
      {item.id === selected && !query.isFetching ? <Detail api={api} locale={locale} id={item.id} /> :
        <Outcome row={item} locale={locale} />}
      <Action label={t("citizenDetails")} variant="secondary" disabled={query.isFetching}
        onPress={() => { select(selected === item.id ? undefined : item.id); }} />
    </View>}
    ListFooterComponent={query.hasNextPage ? <Action label={t("more")} disabled={query.isFetching}
      onPress={() => { query.fetchNextPage().catch(report); }} /> : undefined} />;
}

export function RequestHistory({ session, locale, close }: { session: CitizenSession; locale: Locale; close: () => void }) {
  const [cache] = useState(() => new QueryClient());
  const [api] = useState(() => session.requests());
  useEffect(() => () => { cache.clear(); }, [cache]);
  return <QueryClientProvider client={cache}>
    <View className="flex-1 gap-3 px-6">
      <Action label={locale.t("citizenBack")} variant="secondary" onPress={close} />
      <Requests api={api} locale={locale} />
    </View>
  </QueryClientProvider>;
}
