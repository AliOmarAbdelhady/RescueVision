import { CheckCheck, MailOpen, MapPinned } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { inbox, type Gateway, type Notification, type Profile } from "@rescuevision/api";
import { notificationText, type language } from "@rescuevision/i18n";
import { Action, Command } from "@rescuevision/ui";
import { describe, Results } from "../common";
import { InboxFrame, InboxWait, note } from "./ghost";

type Locale = ReturnType<typeof language>;
interface Props { client: Gateway; user: Profile; locale: Locale }

function Row({ row, locale, api, command, open }: {
  row: Notification; locale: Locale; api: ReturnType<typeof inbox>;
  command: Pick<Parameters<typeof Command>[0], "locale" | "after" | "describe">; open: (incident: string) => void;
}) {
  const { t } = locale;
  const heading = t(row.kind) + " · " + t("severity") + " " + row.severity.toLocaleString(locale.locale);
  const when = new Date(row.created_at).toLocaleString(locale.locale);
  const incident = row.incident_id;
  return <li data-unread={row.read_at === null || undefined} className={note}>
    <p className="text-sm text-fg-muted">{heading}</p>
    <bdi className="font-semibold">{notificationText(t, row, "title")}</bdi>
    <p><bdi>{notificationText(t, row, "body")}</bdi></p>
    <p className="text-sm text-fg-muted">{when}{row.read_at === null && <> · <strong className="text-accent">{t("unread")}</strong></>}</p>
    <div className="flex flex-wrap items-start gap-2 empty:hidden">
      {incident && <Action icon={MapPinned} variant="secondary" label={t("openIncident")} onPress={() => { open(incident); }} />}
      {row.read_at === null && <Command icon={MailOpen} compact {...command} label={t("markRead")} run={async () => {
        await api.read([row.id]);
        return t("done");
      }} />}
    </div>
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
  return <InboxFrame locale={locale} unread={unread} select={setUnread}>
    {failed && <p role="alert">{t("errors.unknown")}</p>}
    {query.isSuccess && ids.length > 0 && ids.length <= api.maxRead && <Command icon={CheckCheck} key={ids.join(",")} {...command} label={t("markAllRead")} run={async () => {
      await api.read(ids);
      return t("done");
    }} />}
    <Results locale={locale} query={query} empty={!rows?.length} pending={<InboxWait locale={locale} unread={unread} />}>
      <ul className="divide-y divide-border">
        {rows?.map(row => <Row key={row.id} row={row} locale={locale} api={api} command={command} open={open} />)}
      </ul>
    </Results>
  </InboxFrame>;
}
