import { RecordRow } from "../record";
import { Pencil, Plus, Star, StarOff, UserRoundMinus, UserRoundPlus, UsersRound, Truck } from "lucide-react";
import { useState, type ReactNode } from "react";
import { z } from "zod";
import type { components, Directory, Profile, Teams } from "@rescuevision/api";
import { Action, Command, Select, type Input } from "@rescuevision/ui";
import { type AdminProps, ascii, Heading, Results, roleLabel, text, useCommand, value } from "../common";
import { RowGhost } from "../ghosts";
import { MembersWait, TeamsWait, VehiclesWait } from "./ghosts";

type Team = components["schemas"]["Team"];
interface Props { api: Teams; directory?: Directory; user: Profile; locale: AdminProps["locale"] }
type Key = Parameters<Props["locale"]["t"]>[0];

const teamTypes = ["AMBULANCE_UNIT", "FIRE_ENGINE", "RESCUE_SQUAD", "POLICE_PATROL", "DRONE_CREW", "COMMAND_UNIT"] as const;
const teamStates = ["AVAILABLE", "DEPLOYED", "OFF_DUTY"] as const;
const vehicleTypes = ["AMBULANCE", "FIRE_TRUCK", "PATROL_CAR", "OFFROAD_4X4", "BOAT", "DRONE"] as const;
const vehicleStates = ["AVAILABLE", "IN_USE", "OUT_OF_SERVICE"] as const;

function choice(t: Props["locale"]["t"], key: string, label: string, codes: readonly Key[], initial = ""): Input {
  return { key, label, initial, limit: 32, schema: z.enum(codes as [string, ...string[]]),
    choices: codes.map(code => ({ value: code, label: t(code) })) };
}
const optional = (schema: z.ZodType) => z.union([z.literal(""), schema]);
const depth = z.preprocess(ascii, optional(z.string().regex(/^\d{1,3}$/).refine(digits => Number(digits) <= 500)));

function Writer({ user, children }: Pick<Props, "user"> & { children: ReactNode }) {
  if (user.permissions.includes("team.manage") && (user.agency || user.role_code === "PLATFORM_ADMIN")) return <>{children}</>;
  return null;
}

function AgencyFilter({ agencies, locale, selected, select }: {
  agencies: { id: string; name: string }[]; locale: Props["locale"]; selected?: string; select: (id?: string) => void;
}) {
  const { t } = locale;
  return <label className="grid gap-1 text-sm">
    <span>{t("agencyChoice")}</span>
    <Select value={selected ?? ""} onChange={event => { select(event.target.value || undefined); }}>
      <option value="">{t("allAgencies")}</option>
      {agencies.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
    </Select>
  </label>;
}

function agencyInput(t: Props["locale"]["t"], agencies: { id: string; name: string }[], initial = ""): Input {
  return {
    key: "agency_id", label: t("agencyChoice"), initial, limit: 36, schema: z.uuid(),
    choices: agencies.map(row => ({ value: row.id, label: row.name })),
  };
}

type Roster = Props & { team: Team };

function AddResponder(props: Roster & { person?: components["schemas"]["UserOut"] }) {
  const { team, api, locale: { t }, person } = props;
  const command = useCommand(props);
  const id = { key: "user_id", label: t("responderId"), limit: 36, schema: z.uuid() };
  const subject = person && person.full_name + " · " + person.id.slice(-8);
  return <Command icon={UserRoundPlus} subject={subject} {...command} label={subject ? t("addMember") + " · " + subject : t("addMember")}
    inputs={[...(person ? [] : [id]), choice(t, "is_leader", t("leader"), ["no", "yes"], "no")]}
    run={async values => {
      await api.addMember(team.id, { user_id: person?.id ?? z.uuid().parse(values.user_id), is_leader: values.is_leader === "yes" });
      return t("done");
    }} />;
}

function Responders(props: Roster) {
  const query = props.api.useResponders(props.team.agency_id);
  const rows = query.data?.pages.flatMap(page => page.items);
  return <Results locale={props.locale} query={query} empty={!rows?.length} pending={<RowGhost icon={UserRoundPlus} note="sm" />}>
    {query.isSuccess && rows?.map(person => <div data-row="" key={person.id}><AddResponder {...props} person={person} /></div>)}
  </Results>;
}

function Members(props: Roster) {
  const [open, toggle] = useState(false);
  const { api, locale, team } = props;
  const { t } = locale;
  const command = useCommand(props);
  const query = api.useMembers(team.id);
  const rows = query.data?.pages.flatMap(page => page.items);
  return <section className="grid min-inline-0 gap-2" aria-label={t("members")}>
    <Heading title={t("members")}><Writer {...props}>
      <AddResponder {...props} />
      {(props.user.role_code === "PLATFORM_ADMIN" || team.agency_id === props.user.agency?.id) && <>
        <Action icon={UsersRound} variant="secondary" label={t(open ? "hideResponders" : "availableResponders")} expanded={open} onPress={() => { toggle(!open); }} />
        {open && <div><Responders {...props} /></div>}
      </>}
    </Writer></Heading>
    <Results locale={locale} query={query} empty={!rows?.length} pending={<MembersWait locale={locale} writer={props.user.permissions.includes("team.manage")} />}>
      {rows?.map(row => <div key={row.id} data-toolbar="" data-row="" className="flex min-inline-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="me-auto grid min-inline-0">
          <span className="flex flex-wrap items-center gap-2">
            {row.full_name ? <bdi className="text-sm font-semibold wrap-anywhere">{row.full_name}</bdi>
              : <bdi className="font-mono text-xs wrap-anywhere text-fg-muted">{row.user_id}</bdi>}
            {row.is_leader && <span className="rounded-md bg-gold/15 px-2 py-0.5 text-xs font-semibold text-gold">{t("leader")}</span>}
          </span>
          {row.role_code && <span className="text-xs text-fg-muted">{roleLabel(t, row.role_code)}</span>}
        </span>
        <Writer {...props}>
          <Command icon={row.is_leader ? StarOff : Star} {...command} label={t(row.is_leader ? "removeLeader" : "makeLeader")} run={async () => {
            await api.lead(team.id, row.user_id, !row.is_leader);
            return t("done");
          }} />
          <Command icon={UserRoundMinus} destructive {...command} label={t("removeMember")} run={async () => {
            await api.remove(team.id, row.user_id);
            return t("done");
          }} />
        </Writer>
      </div>)}
    </Results>
  </section>;
}

function useAgencyList(user: Profile, directory?: Directory) {
  const query = directory?.useAgencies();
  const rows = user.agency ? [] : (query?.data?.pages.flatMap(page => page.items).filter(row => row.is_active) ?? []);
  return rows;
}

export function TeamsPanel(props: Props) {
  const { api, locale, user, directory } = props;
  const { t } = locale;
  const [selected, select] = useState<string>();
  const [agencyFilter, setAgencyFilter] = useState<string>();
  const agencies = useAgencyList(user, directory);
  const command = useCommand(props);
  const query = api.useTeams(agencyFilter);
  const rows = query.data?.pages.flatMap(page => page.items);
  return <>
    {!user.agency && agencies.length > 0 && <AgencyFilter agencies={agencies} locale={locale} selected={agencyFilter} select={setAgencyFilter} />}
    <Heading title={t("teams")}><Writer {...props}>
      <Command icon={Plus} {...command} primary label={t("addTeam")} inputs={[
        ...(!user.agency ? [agencyInput(t, agencies, agencyFilter ?? "")] : []),
        text("name", t("name")), choice(t, "team_type", t("teamType"), teamTypes),
      ]}
        run={async values => {
          await api.createTeam({
            name: value(values, "name"), team_type: z.enum(teamTypes).parse(values.team_type),
            ...(!user.agency ? { agency_id: z.uuid().parse(values.agency_id) } : {}),
          });
          return t("done");
        }} />
    </Writer></Heading>
    <Results locale={locale} query={query} empty={!rows?.length} pending={<TeamsWait />}>
      {rows?.map(row => <RecordRow key={row.id} icon={UsersRound} label={row.name}
        meta={<>{t(row.team_type)} · {t(row.status)}</>}
        expanded={selected === row.id} toggle={() => { select(selected === row.id ? undefined : row.id); }}>
        {selected === row.id && <>
          <Writer {...props}>
            <Command icon={Pencil} {...command} label={t("editTeam")} inputs={[
              text("name", t("name"), row.name), choice(t, "status", t("status"), teamStates, row.status),
            ]} run={async values => {
              await api.editTeam(row.id, { name: value(values, "name"), status: z.enum(teamStates).parse(values.status) });
              return t("done");
            }} />
          </Writer>
          <Members {...props} team={row} />
        </>}
      </RecordRow>)}
    </Results>
  </>;
}

export function VehiclesPanel(props: Props) {
  const { api, locale, user, directory } = props;
  const { t } = locale;
  const [agencyFilter, setAgencyFilter] = useState<string>();
  const agencies = useAgencyList(user, directory);
  const command = useCommand(props);
  const query = api.useVehicles(agencyFilter);
  const teams = api.useTeams(agencyFilter);
  const rows = query.data?.pages.flatMap(page => page.items);
  const known = teams.data?.pages.flatMap(page => page.items) ?? [];
  const team = (initial = ""): Input => ({
    key: "team_id", label: t("team"), initial, limit: 36, schema: optional(z.uuid()),
    choices: [{ value: "", label: t("noTeam") }, ...known.map(row => ({ value: row.id, label: row.name }))],
  });
  const teamOf = (values: Record<string, string>) => values.team_id ? z.uuid().parse(values.team_id) : null;
  return <>
    {!user.agency && agencies.length > 0 && <AgencyFilter agencies={agencies} locale={locale} selected={agencyFilter} select={setAgencyFilter} />}
    <Heading title={t("vehicles")}><Writer {...props}>
      <Command icon={Plus} {...command} label={t("addVehicle")} inputs={[
        ...(!user.agency ? [agencyInput(t, agencies, agencyFilter ?? "")] : []),
        text("call_sign", t("callSign"), "", 40), choice(t, "vehicle_type", t("vehicleType"), vehicleTypes),
        { key: "plate_number", label: t("plateNumber"), limit: 32, schema: optional(z.string().trim().min(1).max(32)) },
        { key: "max_water_depth_cm", label: t("waterDepth"), limit: 3, schema: depth },
        team(),
      ]} run={async values => {
        const cm = ascii(values.max_water_depth_cm);
        const plate = (values.plate_number ?? "").trim();
        await api.createVehicle({
          call_sign: value(values, "call_sign"), vehicle_type: z.enum(vehicleTypes).parse(values.vehicle_type),
          plate_number: plate === "" ? null : plate, max_water_depth_cm: cm ? Number(cm) : null,
          team_id: teamOf(values),
          ...(!user.agency ? { agency_id: z.uuid().parse(values.agency_id) } : {}),
        });
        return t("done");
      }} />
    </Writer></Heading>
    <Results locale={locale} query={query} empty={!rows?.length} pending={<VehiclesWait />}>
      {rows?.map(row => <div key={row.id} data-toolbar="" data-row="" className="flex min-inline-0 flex-wrap items-center gap-3">
        <Truck aria-hidden className="block-5 inline-5 shrink-0 text-accent" />
        <span className="me-auto text-sm font-semibold"><bdi>{row.call_sign}</bdi></span>
        <p className="text-xs text-fg-muted">{t(row.vehicle_type)} · {t(row.status)}</p>
        <Writer {...props}>
          <Command icon={Pencil} compact {...command} label={t("editVehicle")} inputs={[
            choice(t, "status", t("status"), vehicleStates, row.status), team(row.team_id ?? ""),
          ]} run={async values => {
            await api.editVehicle(row.id, { status: z.enum(vehicleStates).parse(values.status), team_id: teamOf(values) });
            return t("done");
          }} />
        </Writer>
      </div>)}
    </Results>
  </>;
}
