import type { Navigation } from "./search";
import { Planner } from "./planner";
import { MissionRoutes } from "./routes";
import { ArrowLeft, ArrowLeftRight, Link2, Pencil, Plus, ListChecks } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { z } from "zod";
import { intent, lifecycle, missions, zones, type Missions as Api } from "@rescuevision/api";
import { Bone, Skeleton, Action, Command, Invalid, RecoveryBoundary, type Input } from "@rescuevision/ui";
import { fill, Heading, Pending, Results, text, useCommand, value } from "../common";
import { RecordRow } from "../record";
import { Assignments } from "./assignments";
import { pick, type Detail, type Locale, type Props } from "./manage";
import { RowGhost, TimelineGhost, Tools, Known } from "../ghosts";
import { MissionsWait, part } from "./ghosts";

const Links = lazy(() => import("./mission-links"));

type Mission = Awaited<ReturnType<Api["create"]>>;
type State = Mission["status"];
const types = ["SEARCH_RESCUE", "MEDICAL_EVACUATION", "FIRE_SUPPRESSION", "ROAD_SECURITY", "DAMAGE_SURVEY", "DRONE_SURVEY", "EVACUATION"] as const;
const progress: Partial<Record<State, "IN_PROGRESS" | "COMPLETED">> = { ASSIGNED: "IN_PROGRESS", IN_PROGRESS: "COMPLETED" };
const open: readonly State[] = ["PLANNED", "ASSIGNED", "IN_PROGRESS"];

function priority(locale: Locale, initial = "3"): Input {
  return { key: "priority", label: locale.t("priority"), initial, limit: 1, schema: z.enum(["1", "2", "3", "4"]),
    choices: [1, 2, 3, 4].map(level => ({ value: String(level), label: level.toLocaleString(locale.locale) })) };
}
const note = (t: Locale["t"]): Input =>
  ({ key: "note", label: t("note"), limit: 500, schema: z.union([z.literal(""), z.string().trim().min(3).max(500)]) });

function History({ api, locale, id }: { api: Api; locale: Locale; id: string }) {
  const { t } = locale;
  const query = api.useHistory(id);
  const rows = query.data?.pages.flatMap(page => page.items);
  return <section className="grid min-inline-0 gap-3 border-bs border-border pbs-4" aria-label={t("history")}>
    <h4 className="font-semibold">{t("history")}</h4>
    <Results locale={locale} query={query} empty={!rows?.length} pending={<TimelineGhost />}>
      <ol className="grid gap-1">{rows?.map(row => <li key={row.id} className="grid gap-1 border-s-2 border-field-edge ps-4 py-2 wrap-anywhere first:border-gold">
        {fill(t("historyEntry"), { from: row.from_status ? t(row.from_status) : t("unset"), to: t(row.to_status) })}
        <time className="text-sm text-fg-muted tabular-nums" dateTime={row.changed_at}>{new Date(row.changed_at).toLocaleString(locale.locale)}</time>
        {row.note && <p><bdi>{row.note}</bdi></p>}
      </li>)}</ol>
    </Results>
  </section>;
}

function MissionView(props: Props & { api: Api; id: string; item: Detail; navigation?: Navigation; connected?: boolean }) {
  const { api, user, locale, id, item } = props;
  const { t } = locale;
  const [linked, toggleLinks] = useState(false);
  const [changes] = useState(() => lifecycle(props.client, props.scope));
  const command = useCommand({ api: changes, locale });
  const [attempt] = useState(() => intent());
  const query = api.useMission(id);
  const found = query.isSuccess && query.isFetchedAfterMount && query.data.incident_id === item.id ? query.data : undefined;
  const writable = !item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE";
  const owner = writable && found !== undefined && user.agency?.id === found.agency_id && user.permissions.includes("mission.create");
  const next = found && [
    ...(writable && user.permissions.includes("mission.update_status") && progress[found.status] ? [progress[found.status]] : []),
    ...(owner && open.includes(found.status) ? ["CANCELLED" as const] : []),
  ].filter(state => state !== undefined);
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} locale={locale} query={query} pending={<><p className="justify-self-start rounded-lg bg-field px-3 py-1 text-sm font-semibold"><Bone size="sm" /></p><Tools sizes={["md", "md", "lg"]} /><h4 className="font-semibold">{t("assignments")}</h4><RowGhost count={1} note="sm" /><section className={part}><h4 className="font-semibold">{t("history")}</h4><TimelineGhost /></section></>}>
    {found && <>
      <p className="justify-self-start rounded-lg bg-field px-3 py-1 text-sm font-semibold tabular-nums">{fill(t("priorityLevel"), { level: found.priority.toLocaleString(locale.locale) })}</p>
      <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2">
        {owner && open.includes(found.status) && <Command icon={Pencil} {...command} label={t("editMission")} inputs={[text("title", t("missionTitle"), found.title, 160), priority(locale, String(found.priority))]}
            run={async values => {
              await api.edit(id, { title: value(values, "title"), priority: Number(values.priority) });
              return t("done");
            }} />}
        {next && next.length > 0 && <Command icon={ArrowLeftRight} {...command} label={t("changeStatus")} inputs={[pick(t, "status", t("status"), next), note(t)]}
          run={async values => {
            const status = z.enum(["IN_PROGRESS", "COMPLETED", "CANCELLED"]).parse(values.status);
            const reason = (values.note ?? "").trim();
            if (status === "CANCELLED" && found.status === "IN_PROGRESS" && !reason) {
              throw new Invalid({ note: t("errors.cancellation_note_required") });
            }
            const body = { status, note: reason || null };
            await attempt.send(body, key => api.status(id, body, key));
            return t("done");
          }} />}
        {query.isSuccess && query.fetchStatus === "idle" && writable && props.connected && user.permissions.includes("route.plan") &&
          user.agency?.id === found.agency_id && open.includes(found.status) &&
          <Planner client={props.client} user={user} locale={locale} scope={props.scope} incident={item.id} mission={found.id} />}
        {query.isSuccess && user.permissions.includes("incident.view") && <MissionRoutes current={query.fetchStatus === "idle" ? found.active_route_id : null} client={props.client} scope={props.scope}
          locale={locale} incident={item.id} mission={found.id} live={Boolean(props.connected && writable && open.includes(found.status))} />}
        {props.navigation && user.permissions.includes("incident.view") && <>
          <Action icon={Link2} expanded={linked && query.fetchStatus === "idle"} label={t(linked ? "caseHide" : "missionCaseLinks")} variant="secondary" onPress={() => { toggleLinks(!linked); }} />
          {linked && query.fetchStatus === "idle" && <RecoveryBoundary locale={locale}>
            <Suspense fallback={<Skeleton label={t("loading")}><Pending locale={locale}><Known icon={Link2} name="md" /></Pending></Skeleton>}>
              <Links navigation={props.navigation} locale={locale} client={props.client} scope={props.scope} incident={item.id} mission={id} />
            </Suspense>
          </RecoveryBoundary>}
        </>}
      </div>
      <Assignments {...props} mission={found} rows={found.assignments} manage={owner} />
      <History api={api} locale={locale} id={id} />
    </>}
  </Results>;
}

export function MissionsPanel(props: Props & { item: Detail; connected?: boolean; navigation?: Navigation }) {
  const { client, scope, user, locale, item } = props;
  const { t } = locale;
  const [api] = useState(() => missions(client, scope, item.id));
  const [places] = useState(() => zones(client, scope, item.id));
  const [changes] = useState(() => lifecycle(client, scope));
  const command = useCommand({ api: changes, locale });
  const [local, setLocal] = useState<string>();
  const { navigation } = props;
  const selected = navigation ? navigation.selection.mission : local;
  function select(mission?: string) {
    if (navigation) navigation.select({ ...navigation.selection, mission });
    else setLocal(mission);
  }
  const query = api.useMissions();
  const targetZones = places.useZones();
  const targets = targetZones.data?.pages.flatMap(page => page.items) ?? [];
  const rows = query.data?.pages.flatMap(page => page.items);
  const writer = !item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE" &&
    user.permissions.includes("mission.create");
  return <section className="grid min-inline-0 gap-3 border-bs border-border pbs-4" aria-label={t("missions")}>
    <Heading title={t("missions")}>{writer && <Command icon={Plus} {...command} label={t("addMission")} inputs={[
      text("title", t("missionTitle"), "", 160), pick(t, "mission_type", t("missionType"), types), priority(locale),
      { key: "target_zone_id", label: t("targetZone"), limit: 36, schema: z.union([z.literal(""), z.uuid()]),
        choices: [{ value: "", label: t("noTarget") }, ...targets.map(zone => ({ value: zone.id, label: zone.name }))] },
    ]} run={async values => {
      await api.create({ title: value(values, "title"), mission_type: z.enum(types).parse(values.mission_type),
        priority: Number(values.priority), target_zone_id: values.target_zone_id ? z.uuid().parse(values.target_zone_id) : null });
      return t("done");
    }} />}</Heading>
    <Results locale={locale} query={query} empty={!rows?.length} pending={<MissionsWait />}>
      {rows?.map(row => <RecordRow key={row.id} icon={ListChecks} code={row.code} label={row.title} toggle={() => { select(selected === row.id ? undefined : row.id); }}
        expanded={selected === row.id && query.isSuccess && query.isFetchedAfterMount}
        meta={<><span>{t(row.mission_type)}</span><strong data-status={row.status}>{t(row.status)}</strong></>}>
        <MissionView {...props} connected={props.connected && query.fetchStatus === "idle"} api={api} id={row.id} />
      </RecordRow>)}
    </Results>
    {selected && query.isSuccess && query.isFetchedAfterMount && !rows?.some(row => row.id === selected) &&
      user.permissions.includes("incident.view") && <>
        <Action icon={ArrowLeft} label={t("back")} variant="secondary" onPress={() => { select(); }} />
        <MissionView key={selected} {...props} connected={props.connected && query.fetchStatus === "idle"} api={api} id={selected} />
      </>}
  </section>;
}
