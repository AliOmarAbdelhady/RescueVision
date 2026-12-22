import { ChevronDown, ChevronUp, History, UserRound } from "lucide-react-native";
import { useEffect, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CitizenSession, components } from "@rescuevision/api";
import { requestStates, type language } from "@rescuevision/i18n";
import { FieldPanel, SectionHeading, Action } from "@rescuevision/ui/native";
import { report, Status } from "../status";

type Locale = ReturnType<typeof language>;
type Row = components["schemas"]["HelpRequest"];
type Api = ReturnType<CitizenSession["requests"]>;
function Outcome({ row, locale }: { row: Row; locale: Locale }) {
  return <>
    <Text className="border-s-2 border-accent ps-3 font-sans text-base font-semibold text-fg">{locale.t(requestStates[row.status])}</Text>
    {row.status === "REJECTED" && <Text className="font-sans text-base text-fg">{row.rejection_reason ?? locale.t("citizenNoReason")}</Text>}
  </>;
}

function Detail({ api, id, locale }: { api: Api; id: string; locale: Locale }) {
  const query = api.useRequest(id);
  return <>
    <Status shape="history" query={query} locale={locale} />
    {query.isSuccess && <Outcome row={query.data} locale={locale} />}
  </>;
}

function Requests({ api, locale }: { api: Api; locale: Locale }) {
  const { t } = locale;
  const [selected, select] = useState<string>();
  const query = api.useRequests();
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : [];
  return <FlatList className="flex-1" contentContainerClassName="gap-3 pbe-10" data={rows} keyExtractor={row => row.id}
    ListHeaderComponent={<FieldPanel motif="reports">
      <SectionHeading icon={History} label={t("citizenRequests")} />
      <Status shape="history" locale={locale} query={query} />
      {query.isSuccess && !rows.length && <Text className="py-4 text-center font-sans text-base text-fg-muted">{t("noRecords")}</Text>}
      {query.shifted && <Action icon={ChevronUp} variant="quiet" label={t("firstPage")} disabled={query.isFetching}
        onPress={() => { select(undefined); query.restart().catch(report); }} />}
    </FieldPanel>}
    renderItem={({ item }) => <FieldPanel motif="reports">
      <Text className="font-sans text-lg font-semibold text-fg">{t(item.request_type)}</Text>
      <Text className="font-sans text-sm text-fg-muted">{new Date(item.created_at).toLocaleString(locale.locale)}</Text>
      <Text className="font-mono text-sm text-fg-muted">{item.id}</Text>
      {item.id === selected && !query.isFetching ? <Detail api={api} locale={locale} id={item.id} /> :
        <Outcome row={item} locale={locale} />}
      <Action icon={History} label={t("citizenDetails")} expanded={selected === item.id} variant={selected === item.id ? "primary" : "secondary"} disabled={query.isFetching}
        onPress={() => { select(selected === item.id ? undefined : item.id); }} />
    </FieldPanel>}
    ListFooterComponent={query.hasNextPage ? <Action icon={ChevronDown} variant="quiet" label={t("more")} disabled={query.isFetching}
      onPress={() => { query.fetchNextPage().catch(report); }} /> : undefined} />;
}

export function RequestHistory({ session, locale, close }: { session: CitizenSession; locale: Locale; close: () => void }) {
  const [cache] = useState(() => new QueryClient());
  const [api] = useState(() => session.requests());
  useEffect(() => () => { cache.clear(); }, [cache]);
  return <QueryClientProvider client={cache}>
    <View className="flex-1 gap-3 px-5">
      <Action icon={UserRound} label={locale.t("citizenBack")} variant="secondary" onPress={close} />
      <Requests api={api} locale={locale} />
    </View>
  </QueryClientProvider>;
}
