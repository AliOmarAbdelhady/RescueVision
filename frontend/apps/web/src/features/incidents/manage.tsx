import { ArrowLeftRight, Check, LogOut, MailPlus, Pencil, Plus, X } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { directory, lifecycle, type components, type Gateway, type Profile, type Scope } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Skeleton, Command, Invalid, type Input } from "@rescuevision/ui";
import { ascii, text, useCommand, value } from "../common";
import { Known } from "../ghosts";

export type Detail = Pick<components["schemas"]["rescuevision_api__incidents__schemas__Summary"],
  "id" | "name" | "severity" | "status" | "lead_agency_id" | "is_historical" | "participation_status">;
type Participant = components["schemas"]["Participant"];
export type Locale = ReturnType<typeof language>;
export interface Props { client: Gateway; scope: Scope; user: Profile; locale: Locale }

const disasters = ["EARTHQUAKE", "FLOOD", "FIRE", "STORM", "TSUNAMI", "LANDSLIDE", "EXPLOSION", "OTHER"] as const;
const corners = ["west", "south", "east", "north"] as const;
export const degrees = z.preprocess(ascii, z.string().regex(/^-?\d{1,3}(\.\d{1,7})?$/));

export function pick(t: Locale["t"], key: string, label: string, codes: readonly Parameters<Locale["t"]>[0][], initial = ""): Input {
  return { key, label, initial, limit: 16, schema: z.enum(codes as [string, ...string[]]),
    choices: codes.map(code => ({ value: code, label: t(code) })) };
}
export function severity(locale: Locale, initial = ""): Input {
  return { key: "severity", label: locale.t("severity"), initial, limit: 1, schema: z.enum(["1", "2", "3", "4", "5"]),
    choices: [1, 2, 3, 4, 5].map(level => ({ value: String(level), label: level.toLocaleString(locale.locale) })) };
}

// A rectangle typed as four edges: the list alternative to drawing on the map (W8).
export function ring(t: Locale["t"], values: Record<string, string>): [number, number][] {
  const edge = (key: typeof corners[number]) => Number(ascii(values[key]));
  const [west, south, east, north] = [edge("west"), edge("south"), edge("east"), edge("north")];
  const wrong: Record<string, string> = {};
  if (!(west >= -180 && east <= 180 && west < east)) wrong.east = t("errors.invalid_geometry");
  if (!(south >= -90 && north <= 90 && south < north)) wrong.north = t("errors.invalid_geometry");
  if (Object.keys(wrong).length) throw new Invalid(wrong);
  return [[west, south], [east, south], [east, north], [west, north], [west, south]];
}
export const edges = (t: Locale["t"]): Input[] => corners.map(key => ({ key, label: t(key), limit: 12, schema: degrees }));

export function Declare(props: Props) {
  const { client, scope, user, locale } = props;
  const { t } = locale;
  const [api] = useState(() => lifecycle(client, scope));
  const command = useCommand({ api, locale });
  if (!user.agency || !user.permissions.includes("incident.create")) return null;
  return <Command icon={Plus} {...command} primary label={t("declareIncident")} inputs={[
    text("name", t("name"), "", 160), pick(t, "disaster_type", t("disasterType"), disasters), severity(locale),
    ...edges(t),
    pick(t, "confirm_overlap", t("confirmOverlap"), ["no", "yes"], "no"),
  ]} run={async values => {
    await api.declare({
      name: value(values, "name"), disaster_type: z.enum(disasters).parse(values.disaster_type),
      severity: Number(values.severity), area: { type: "MultiPolygon", coordinates: [[ring(t, values)]] }, confirm_overlap: values.confirm_overlap === "yes",
    });
    return t("done");
  }} />;
}

function Invite(props: Props & { id: string; taken: Set<string> }) {
  const { client, user, locale, id, taken } = props;
  const { t } = locale;
  const [agencies] = useState(() => directory(client, user));
  const [api] = useState(() => lifecycle(client, props.scope));
  const command = useCommand({ api, locale });
  const query = agencies.useAgencies();
  if (query.isLoading) return <Skeleton label={t("loading")}><Known icon={MailPlus} label={t("inviteAgency")} /></Skeleton>;
  const rows = query.data?.pages.flatMap(page => page.items) ?? [];
  const choices = rows.filter(row => row.is_active && !taken.has(row.id)).map(row => ({ value: row.id, label: row.name }));
  if (!choices.length) return null;
  return <Command icon={MailPlus} {...command} label={t("inviteAgency")}
    inputs={[{ key: "agency_id", label: t("agencies"), limit: 36, schema: z.uuid(), choices }]}
    run={async values => {
      await api.invite(id, z.uuid().parse(values.agency_id));
      return t("done");
    }} />;
}

function withdrawLabel(t: Locale["t"], agency: string) {
  return t("withdrawAgency").replace("{agency}", agency);
}

export function Manage(props: Props & { item: Detail; agencies: Participant[] }) {
  const { client, scope, user, locale, item, agencies } = props;
  const { t } = locale;
  const [api] = useState(() => lifecycle(client, scope));
  const command = useCommand({ api, locale });
  if (item.is_historical) return <p className="text-sm text-fg-muted">{t("errors.incident_read_only")}</p>;
  if (item.status === "CLOSED") return null;
  const lead = user.agency?.id === item.lead_agency_id;
  const manager = lead && user.permissions.includes("incident.create");
  const inviter = user.permissions.includes("incident.invite");
  const next = (["CONTAINED", "CLOSED"] as const).filter(status => status !== item.status);
  return <section data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2 empty:hidden" aria-label={t("manageIncident")}>
    {item.participation_status === "INVITED" && inviter && <>
      <Command icon={Check} {...command} label={t("acceptInvitation")} run={async () => { await api.answer(item.id, true); return t("done"); }} />
      <Command icon={X} {...command} label={t("declineInvitation")} run={async () => { await api.answer(item.id, false); return t("done"); }} />
    </>}
    {manager && <>
      <Command icon={Pencil} {...command} label={t("editIncident")} inputs={[text("name", t("name"), item.name, 160), severity(locale, String(item.severity))]}
        run={async values => {
          await api.edit(item.id, { name: value(values, "name"), severity: Number(values.severity) });
          return t("done");
        }} />
      <Command icon={ArrowLeftRight} {...command} label={t("changeStatus")} inputs={[pick(t, "status", t("status"), next)]} run={async values => {
        await api.transition(item.id, z.enum(["CONTAINED", "CLOSED"]).parse(values.status));
        return t("done");
      }} />
    </>}
    {lead && inviter && <Invite {...props} id={item.id} taken={new Set(agencies.map(row => row.agency_id))} />}
    {agencies.filter(row => row.participation === "SUPPORT" && row.status !== "WITHDRAWN").map(row =>
      ((lead && inviter) || (row.agency_id === user.agency?.id && row.status === "ACTIVE" && user.role_code === "COMMANDER"))
        ? <Command icon={LogOut} destructive key={row.agency_id} {...command} label={withdrawLabel(t, row.agency_name)} run={async () => {
            await api.withdraw(item.id, row.agency_id);
            return t("done");
          }} />
        : null)}
  </section>;
}

export function point(t: Locale["t"], values: Record<string, string>): [number, number] {
  const lat = Number(ascii(values.lat));
  const lon = Number(ascii(values.lon));
  const wrong: Record<string, string> = {};
  if (!(lat >= -90 && lat <= 90)) wrong.lat = t("errors.invalid_geometry");
  if (!(lon >= -180 && lon <= 180)) wrong.lon = t("errors.invalid_geometry");
  if (Object.keys(wrong).length) throw new Invalid(wrong);
  return [lon, lat];
}

export const pointFields = (t: Locale["t"]): Input[] => [
  { key: "lat", label: t("latitude"), limit: 12, schema: degrees },
  { key: "lon", label: t("longitude"), limit: 12, schema: degrees },
];
