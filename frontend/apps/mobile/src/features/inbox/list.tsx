import { Bell, ChevronDown, ChevronUp, ListFilter, MailOpen, MapPinned } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { AppState, Text, View } from "react-native";
import { inbox, useIncident, type Gateway, type Profile, type Scope } from "@rescuevision/api";
import { moment, notificationText, type language } from "@rescuevision/i18n";
import { Bone, FieldPanel, SectionHeading, Action, Skeleton, times } from "@rescuevision/ui/native";
import { Known } from "../ghosts";
import { watchInbox } from "../services";
import { message, report, Status } from "../status";

type Locale = ReturnType<typeof language>;
interface Props { client: Gateway; locale: Locale; user: Profile }

function LinkedIncident({ client, locale, scope, id }: Omit<Props, "user"> & { scope: Scope; id: string }) {
  const query = useIncident(client, scope, id);
  const incident = query.isSuccess && !query.isFetching && query.isFetchedAfterMount && query.data.pages[0];
  return <View className="gap-2 rounded-xl bg-field p-3">
    <Status tight locale={locale} query={query} pending={<Bone size="xl" />} />
    {incident && <Text className="font-sans text-base text-fg">{incident.name} · {locale.t(incident.status)}</Text>}
  </View>;
}

function NoticeGhost({ locale: { t }, unread, opens }: { locale: Locale; unread: boolean; opens: boolean }) {
  return <FieldPanel motif="reports"><Skeleton silent label={t("loading")}><View className="gap-3">
    <View className="gap-2">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Bone size="sm" type="font-sans text-sm" />
        <View className="flex-row items-center rounded-lg bg-field px-2 py-1"><Text className="font-sans text-sm font-medium text-fg">{t("severity")} </Text><Bone size="xs" type="font-sans text-sm" /></View>
      </View>
      <Bone size="xl" type="font-sans text-lg" />
      <View><Bone size="full" /><Bone size="lg" /></View>
      <View className="flex-row flex-wrap items-center gap-2">
        {unread && <Text className="rounded-lg bg-accent/10 px-2 py-1 font-sans text-sm font-semibold text-accent">{t("unread")}</Text>}
        <View className="flex-1"><Bone size="sm" type="font-sans text-sm" /></View>
        {unread && <Known icon={MailOpen} quiet label={t("markRead")} />}
      </View>
    </View>
    {opens && <Known icon={MapPinned} closed label={t("openIncident")} />}
  </View></Skeleton></FieldPanel>;
}

export function useInboxRows({ client, user, locale }: Props) {
  const { t } = locale;
  const [scope] = useState<Scope>(() => ({ channel: "mobile", actor: user.id, agency: user.agency?.id }));
  const [api] = useState(() => inbox(client, scope));
  const after = api.useChanges();
  const [unread, filter] = useState(true);
  const [selected, select] = useState<string>();
  const [busy, wait] = useState(false);
  const [failure, fail] = useState<string>();
  const query = api.useNotifications(unread);
  const { refetch } = query;
  const latest = useRef(query);
  useEffect(() => { latest.current = query; }, [query]);
  useEffect(() => {
    function refresh() {
      select(undefined);
      if (latest.current.shifted) latest.current.restart().catch(report);
      else refetch().catch(report);
    }
    const stop = watchInbox(refresh);
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") refresh();
    });
    return () => { stop(); subscription.remove(); };
  }, [refetch]);
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : [];
  function read(id: string) {
    wait(true);
    fail(undefined);
    api.read([id]).then(() => after()).catch((error: unknown) => { fail(message(locale, error)); })
      .finally(() => { wait(false); });
  }
  return [<FieldPanel motif="reports" key="inbox-header">
    <SectionHeading icon={Bell} label={t("notifications")} />
    <Action icon={ListFilter} variant="secondary" label={t(unread ? "allNotifications" : "unreadOnly")}
      onPress={() => { select(undefined); fail(undefined); filter(!unread); }} />
    <Status locale={locale} query={query} />
    {failure && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{failure}</Text>}
    {query.isSuccess && !rows.length && <Text className="py-4 text-center font-sans text-base text-fg-muted">{t("inboxEmpty")}</Text>}
    {query.shifted && <Action icon={ChevronUp} variant="quiet" label={t("firstPage")} disabled={query.isFetching}
      onPress={() => { select(undefined); query.restart().catch(report); }} />}
  </FieldPanel>, ...(query.isLoading ? times(2, index => <NoticeGhost key={"inbox-pending-" + String(index)} locale={locale} unread={unread}
    opens={user.permissions.includes("incident.view")} />) : []), ...rows.map(row => <FieldPanel motif="reports" key={"inbox-" + row.id}>
      <View className="gap-2">
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <Text className="shrink font-sans text-sm font-semibold text-accent">{t(row.kind)}</Text>
          <Text className="rounded-lg bg-field px-2 py-1 font-sans text-sm font-medium text-fg">{t("severity")} {row.severity.toLocaleString(locale.locale)}</Text>
        </View>
        <Text className="font-sans text-lg font-semibold text-fg">{notificationText(t, row, "title")}</Text>
        <Text className="font-sans text-base text-fg">{notificationText(t, row, "body")}</Text>
        <View className="flex-row flex-wrap items-center gap-2">
          {row.read_at === null && <Text className="rounded-lg bg-accent/10 px-2 py-1 font-sans text-sm font-semibold text-accent">{t("unread")}</Text>}
          <Text className="flex-1 font-sans text-sm text-fg-muted">{moment(locale, Date.parse(row.created_at))}</Text>
          {row.read_at === null && <Action icon={MailOpen} variant="quiet" label={t("markRead")} disabled={busy || query.isFetching} onPress={() => { read(row.id); }} />}
        </View>
      </View>
      {row.incident_id && user.permissions.includes("incident.view") && <>
        <Action icon={MapPinned} expanded={selected === row.id} variant={selected === row.id ? "primary" : "secondary"} label={t("openIncident")} disabled={query.isFetching}
          onPress={() => { select(selected === row.id ? undefined : row.id); }} />
        {selected === row.id && !query.isFetching &&
          <LinkedIncident client={client} locale={locale} scope={scope} id={row.incident_id} />}
      </>}
    </FieldPanel>), <View key="inbox-footer">
    {query.isSuccess && query.hasNextPage && <Action icon={ChevronDown} variant="quiet" label={t("more")} disabled={query.isFetching}
      onPress={() => { query.fetchNextPage().catch(report); }} />}
  </View>];
}

export function MobileInbox(props: Props) {
  return <View className="gap-3">{useInboxRows(props)}</View>;
}
