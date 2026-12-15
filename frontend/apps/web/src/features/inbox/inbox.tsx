import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { inbox, type Gateway, type Notification, type Profile } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, Command } from "@rescuevision/ui";
import { describe, Results } from "../common";

type Locale = ReturnType<typeof language>;
type Key = Parameters<Locale["t"]>[0];
interface Props { client: Gateway; user: Profile; locale: Locale }

// Server notifications carry catalogue keys; hazard rules carry their own authored text, shown as written.
const keys: readonly string[] = ["sos", "assignment", "invitation", "route_changed"]
  .flatMap(kind => ["notifications." + kind + ".title", "notifications." + kind + ".body"]);
function message(t: Locale["t"], value: string) {
  return keys.includes(value) ? t(value as Key) : value;
}

function Row({ row, locale, api, command, open }: {
  row: Notification; locale: Locale; api: ReturnType<typeof inbox>;
  command: Pick<Parameters<typeof Command>[0], "locale" | "after" | "describe">; open: (incident: string) => void;
}) {
  const { t } = locale;
  const heading = t(row.kind) + " · " + t("severity") + " " + row.severity.toLocaleString(locale.locale);
  const when = new Date(row.created_at).toLocaleString(locale.locale);
  const incident = row.incident_id;
  return <li className="grid gap-2 rounded-lg bg-surface-raised p-3">
    <p className="text-sm text-fg-muted">{heading}</p>
    <bdi className="font-semibold">{message(t, row.title)}</bdi>
    <p><bdi>{message(t, row.body)}</bdi></p>
    <p className="text-sm text-fg-muted">{when}{row.read_at === null && <> · <strong>{t("unread")}</strong></>}</p>
    {incident && <Action variant="secondary" label={t("openIncident")} onPress={() => { open(incident); }} />}
    {row.read_at === null && <Command {...command} label={t("markRead")} run={async () => {
      await api.read([row.id]);
      return t("done");
    }} />}
  </li>;
}

export function InboxPanel({ client, user, locale }: Props) {
  const { t } = locale;
  const [api] = useState(() => inbox(client, { channel: "web", actor: user.id, agency: user.agency?.id }));
  const [unread, setUnread] = useState(true);
  const [failed, fail] = useState(false);
  const navigate = useNavigate();
  const command = { locale, after: api.useChanges(), describe: (error: unknown, fields: string[]) => describe(locale, error, fields) };
  const query = api.useNotifications(unread);
  const rows = query.data?.pages.flatMap(page => page.items);
  const ids = rows?.filter(row => row.read_at === null).map(row => row.id) ?? [];
  function open(incident: string) {
    fail(false);
    navigate({ to: "/", search: { incident } }).catch(() => { fail(true); });
  }
  return <section className="grid min-inline-0 gap-3" aria-label={t("notifications")}>
    <h2 className="text-2xl font-semibold">{t("notifications")}</h2>
    <div className="flex flex-wrap gap-2">
      <Action label={t("unreadOnly")} variant={unread ? "primary" : "secondary"} onPress={() => { setUnread(true); }} />
      <Action label={t("allNotifications")} variant={unread ? "secondary" : "primary"} onPress={() => { setUnread(false); }} />
    </div>
    {failed && <p role="alert">{t("errors.unknown")}</p>}
    {query.isSuccess && ids.length > 0 && ids.length <= api.maxRead && <Command key={ids.join(",")} {...command} label={t("markAllRead")} run={async () => {
      await api.read(ids);
      return t("done");
    }} />}
    <Results locale={locale} query={query} empty={!rows?.length}>
      <ul className="grid gap-3">
        {rows?.map(row => <Row key={row.id} row={row} locale={locale} api={api} command={command} open={open} />)}
      </ul>
    </Results>
  </section>;
}
