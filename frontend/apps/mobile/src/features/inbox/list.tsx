import { useEffect, useRef, useState } from "react";
import { AppState, Text, View } from "react-native";
import { inbox, useIncident, type Gateway, type Profile, type Scope } from "@rescuevision/api";
import { notificationText, type language } from "@rescuevision/i18n";
import { Action } from "@rescuevision/ui/native";
import { watchInbox } from "../services";
import { message, report, Status } from "../status";

type Locale = ReturnType<typeof language>;
interface Props { client: Gateway; locale: Locale; user: Profile }

function LinkedIncident({ client, locale, scope, id }: Omit<Props, "user"> & { scope: Scope; id: string }) {
  const query = useIncident(client, scope, id);
  const incident = query.isSuccess && !query.isFetching && query.isFetchedAfterMount && query.data.pages[0];
  return <View className="gap-2">
    <Status locale={locale} query={query} />
    {incident && <Text className="text-fg">{incident.name} · {locale.t(incident.status)}</Text>}
  </View>;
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
  return [<View key="inbox-header" className="gap-3">
    <Text accessibilityRole="header" className="text-2xl text-fg">{t("notifications")}</Text>
    <Action variant="secondary" label={t(unread ? "allNotifications" : "unreadOnly")}
      onPress={() => { select(undefined); fail(undefined); filter(!unread); }} />
    <Status locale={locale} query={query} />
    {failure && <Text accessibilityRole="alert" className="text-fg">{failure}</Text>}
    {query.isSuccess && !rows.length && <Text className="text-fg">{t("inboxEmpty")}</Text>}
    {query.shifted && <Action variant="secondary" label={t("firstPage")} disabled={query.isFetching}
      onPress={() => { select(undefined); query.restart().catch(report); }} />}
  </View>, ...rows.map(row => <View key={"inbox-" + row.id} className="gap-2 rounded-lg bg-surface-raised p-3">
      <Text className="text-fg-muted">{t(row.kind)} · {t("severity")} {row.severity.toLocaleString(locale.locale)}</Text>
      <Text className="text-fg">{notificationText(t, row, "title")}</Text>
      <Text className="text-fg">{notificationText(t, row, "body")}</Text>
      <Text className="text-fg-muted">{new Date(row.created_at).toLocaleString(locale.locale)}
        {row.read_at === null && <> · {t("unread")}</>}</Text>
      {row.read_at === null && <Action label={t("markRead")} disabled={busy || query.isFetching} onPress={() => { read(row.id); }} />}
      {row.incident_id && user.permissions.includes("incident.view") && <>
        <Action variant="secondary" label={t("openIncident")} disabled={query.isFetching}
          onPress={() => { select(selected === row.id ? undefined : row.id); }} />
        {selected === row.id && !query.isFetching &&
          <LinkedIncident client={client} locale={locale} scope={scope} id={row.incident_id} />}
      </>}
    </View>), <View key="inbox-footer">
    {query.isSuccess && query.hasNextPage && <Action label={t("more")} disabled={query.isFetching}
      onPress={() => { query.fetchNextPage().catch(report); }} />}
  </View>];
}

export function MobileInbox(props: Props) {
  return <View className="gap-3">{useInboxRows(props)}</View>;
}
