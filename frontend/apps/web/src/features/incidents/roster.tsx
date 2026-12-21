import { Ban, CircleX, Clock3, ClockAlert, UserRoundCheck, UserRoundMinus, UserRoundPlus, UsersRound } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { intent, roster, rosterStates, type Candidate, type Roster, type RosterEntry } from "@rescuevision/api";
import { accessClosed } from "@rescuevision/i18n";
import { Action, Command } from "@rescuevision/ui";
import { fill, Results, roleLabel, useCommand, value } from "../common";
import { Find } from "./find";
import type { Locale, Props } from "./manage";

interface Panel { api: Roster; locale: Locale }
const statusIcons = { ACTIVE: UserRoundCheck, PENDING: Clock3, DECLINED: CircleX, REVOKED: Ban, EXPIRED: ClockAlert };
const reason = z.string().trim().min(3).max(500);
const ends = z.union([z.literal(""), z.iso.datetime({ offset: true })]);

function Person({ api, locale, row, ended }: Panel & { row: RosterEntry; ended: (message: string) => void }) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  const [attempt] = useState(() => intent());
  const time = (key: "rosterUntil" | "rosterOffered" | "rosterSince" | "rosterClosed", at: string) =>
    fill(t(key), { time: new Date(at).toLocaleString(locale.locale) });
  const open = row.state === "ACTIVE" || row.state === "PENDING";
  return <li data-toolbar="" data-row="" className="flex min-inline-0 flex-wrap items-center gap-2 py-3">
    <span className="me-auto grid min-inline-0 gap-1">
      <span className="wrap-anywhere"><bdi className="font-semibold">{row.full_name}</bdi> · {roleLabel(t, row.role_code)} · {t(`access_${row.state}`)}</span>
      <span className="text-sm text-fg-muted">
        {row.accepted_at ? time("rosterSince", row.accepted_at) : time("rosterOffered", row.invited_at)}
        {open && row.expires_at && " · " + time("rosterUntil", row.expires_at)}
        {row.closed_at && " · " + time("rosterClosed", row.closed_at)}
      </span>
      {row.closed_reason && <bdi className="wrap-anywhere text-sm">{accessClosed(t, row.closed_reason)}</bdi>}
    </span>
    {open && <Command icon={UserRoundMinus} destructive {...command} label={fill(t(row.state === "ACTIVE" ? "rosterRevoke" : "rosterWithdraw"), { name: row.full_name })}
      inputs={[{ key: "reason", label: t("rosterReason"), limit: 500, schema: reason }]} run={async values => {
        const body = { version: row.version, reason: value(values, "reason") };
        const receipt = await attempt.send(body, key => api.revoke(row.id, body, key));
        const count = receipt.open_mission_count;
        // The row leaves this list, so the panel keeps the warning about open work.
        ended(fill(t(count ? "rosterOpenWork" : "rosterEnded"), { name: row.full_name, count: count.toLocaleString(locale.locale) }));
        return t("done");
      }} />}
  </li>;
}

function Give({ api, locale, row }: Panel & { row: Candidate }) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  const [attempt] = useState(() => intent());
  const modes = ["DIRECT", "INVITE"] as const;
  return <Command icon={UserRoundPlus} {...command} label={fill(t("rosterGive"), { name: row.full_name })} inputs={[
    { key: "mode", label: t("rosterMode"), initial: "DIRECT", limit: 6, schema: z.enum(modes),
      choices: modes.map(mode => ({ value: mode, label: t(`roster${mode}`) })) },
    { key: "expires_at", label: t("rosterEnds"), limit: 40, schema: ends },
  ]} run={async values => {
    const body = { user_id: row.user_id, mode: z.enum(modes).parse(values.mode), expires_at: values.expires_at === "" ? null : values.expires_at ?? null };
    await attempt.send(body, key => api.give(body, key));
    return t("done");
  }} />;
}

function Candidates({ api, locale }: Panel) {
  const { t } = locale;
  const [q, find] = useState<string>();
  const query = api.useCandidates({ q });
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  return <section aria-label={t("rosterFind")} className="grid min-inline-0 gap-3 rounded-xl border border-border bg-field p-4">
    <p className="text-sm text-fg-muted">{t("rosterFindHelp")}</p>
    <Find locale={locale} label={t("name")} find={find} />
    <Results query={query} locale={locale}>
      {rows?.length === 0 && <p role="status">{t("rosterNoMatch")}</p>}
      <ul className="divide-y divide-border">{rows?.map(row => <li key={row.user_id} data-toolbar="" data-row="" className="flex min-inline-0 flex-wrap items-center gap-2 py-3">
        <p className="me-auto wrap-anywhere"><bdi className="font-semibold">{row.full_name}</bdi> · {roleLabel(t, row.role_code)} · {t(`access_${row.access}`)}</p>
        {row.access === "NONE" && <Give api={api} locale={locale} row={row} />}
      </li>)}</ul>
    </Results>
  </section>;
}

// For the commander and the agency administrator of a participating agency. The server decides every change (W12).
export default function RosterPanel({ client, scope, locale, incident }: Omit<Props, "user"> & { incident: string }) {
  const { t } = locale;
  const [api] = useState(() => roster(client, scope, incident));
  const [state, filter] = useState<RosterEntry["state"]>("ACTIVE");
  const [adding, add] = useState(false);
  const [message, ended] = useState<string>();
  const query = api.useRoster(state);
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  return <section aria-label={t("roster")} className="grid min-inline-0 gap-4">
    <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-3 text-xl font-semibold"><UsersRound aria-hidden className="block-5 inline-5 shrink-0 text-accent" />{t("roster")}</h3>
      <Action icon={UserRoundPlus} variant="secondary" expanded={adding} label={t("rosterFind")} onPress={() => { add(!adding); }} />
    </div>
    <p className="text-sm text-fg-muted">{t("rosterHelp")}</p>
    {message && <p role="status" className="wrap-anywhere font-medium">{message}</p>}
    {adding && <Candidates api={api} locale={locale} />}
    <div data-segments="" className="flex flex-wrap gap-1">{rosterStates.map(item => <Action icon={statusIcons[item]} key={item} label={t(`access_${item}`)}
      pressed={item === state} variant={item === state ? "primary" : "secondary"} onPress={() => { filter(item); }} />)}</div>
    <Results query={query} locale={locale}>
      {rows?.length === 0 && <p role="status">{t("rosterNone")}</p>}
      <ul className="divide-y divide-border">{rows?.map(row => <Person key={row.id + String(row.version)} api={api} locale={locale} row={row} ended={ended} />)}</ul>
    </Results>
  </section>;
}

// Who a refused mission assignment would reach without access.
export function MissingPeople({ client, scope, locale, incident, team }: Omit<Props, "user"> & { incident: string; team: string }) {
  const { t } = locale;
  const [api] = useState(() => roster(client, scope, incident));
  const query = api.useCandidates({ team_id: team, access: "NONE" });
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  return <section aria-label={t("missingPeople")} className="grid min-inline-0 gap-2">
    <strong>{t("missingPeople")}</strong>
    <Results query={query} locale={locale} empty={rows?.length === 0}>
      <ul>{rows?.map(row => <li key={row.user_id}><bdi>{row.full_name}</bdi> · {roleLabel(t, row.role_code)}</li>)}</ul>
    </Results>
  </section>;
}
