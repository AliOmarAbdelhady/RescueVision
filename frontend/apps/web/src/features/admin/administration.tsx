import { RecordRow } from "../record";
import { Calculator, Cpu, Hospital, Pencil, Plus, Power, PowerOff, ShieldAlert, ShieldCheck, Truck, Users, UsersRound, History, Landmark, Phone, SlidersHorizontal } from "lucide-react";
import { Jurisdiction } from "./jurisdiction";
import { lazy, Suspense, useState } from "react";
import { z } from "zod";
import { directory, teams, type Gateway } from "@rescuevision/api";
import { Skeleton, Action, Command, Invalid, RecoveryBoundary } from "@rescuevision/ui";
import { type AdminProps, Results, text, useCommand, value } from "../common";
import { People } from "./people";
import { TeamsPanel, VehiclesPanel } from "./resources";

const types = ["GOVERNMENT", "EMS", "POLICE", "FIRE"] as const;

const phone = z.union([z.literal(""), z.string().trim().min(1).max(32).regex(/^[0-9+()](?:[0-9+() -]*[0-9+()])?$/).regex(/[0-9]/)]);

function Agency(props: AdminProps & { id: string; parents: { id: string; name: string }[]; loading: boolean }) {
  const { api, locale, user, id } = props;
  const { t } = locale;
  const query = api.useAgency(id);
  const agency = query.isSuccess ? query.data : undefined;
  const command = useCommand(props);
  const platform = user.permissions.includes("agency.manage");
  return <Results locale={locale} query={query}>
    {agency && <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>{t(agency.agency_type)}</strong>
        <span className="rounded-md bg-field px-3 py-1 text-sm">{t(agency.is_active ? "ACTIVE" : "inactive")}</span>
      </div>
      {agency.phone && <span className="flex items-center gap-2 text-sm"><Phone aria-hidden className="block-4 inline-4 text-accent" /><bdi dir="ltr">{agency.phone}</bdi></span>}
      {agency.parent_agency_id && <p>{t("parentAgency")} · <bdi className="wrap-anywhere">
        {props.parents.find(row => row.id === agency.parent_agency_id)?.name ?? agency.parent_agency_id}</bdi></p>}
      <div data-toolbar="" className="flex min-inline-0 flex-wrap gap-2 empty:hidden">
        {!query.isFetching && (platform || user.agency?.id === id) && <Command icon={Pencil} {...command} label={t("editAgency")}
          inputs={[text("name", t("name"), agency.name),
            { key: "phone", label: t("phone"), initial: agency.phone ?? "", limit: 32, schema: phone },
            { key: "parent_agency_id", label: t("parentAgency"), initial: "keep", limit: 36,
              schema: z.union([z.literal("keep"), z.literal("clear"), z.uuid()]),
              choices: [{ value: "keep", label: t("keepParent") },
                ...(agency.parent_agency_id ? [{ value: "clear", label: t("clearParent") }] : []),
                ...props.parents.map(row => ({ value: row.id, label: row.name }))] },
          ]} run={async values => {
            const name = value(values, "name");
            const number = phone.parse(values.phone) || null;
            const parent = values.parent_agency_id;
            if (parent !== "keep" && parent !== "clear" && (props.loading || !props.parents.some(row => row.id === parent))) {
              throw new Invalid({ parent_agency_id: t("invalidField") });
            }
            await api.update(id, {
              ...(name !== agency.name && { name }),
              ...(number !== agency.phone && { phone: number }),
              ...(parent !== "keep" && { parent_agency_id: parent === "clear" ? null : z.uuid().parse(parent) }),
            });
            return t("done");
          }} />}
        {platform && <Command icon={agency.is_active ? PowerOff : Power} destructive={agency.is_active} {...command} label={t(agency.is_active ? "deactivateAgency" : "activateAgency")}
          run={async () => {
            await api.update(id, { is_active: !agency.is_active });
            return t("done");
          }} />}
      </div>
      {!query.isFetching && <Jurisdiction {...props} current={agency.jurisdiction} editable={platform || user.agency?.id === id} />}
    </>}
  </Results>;
}

export function Agencies(props: AdminProps) {
  const { api, locale, user } = props;
  const { t } = locale;
  const [selected, select] = useState<string>();
  const query = api.useAgencies();
  const rows = query.data?.pages.flatMap(page => page.items);
  const command = useCommand(props);
  return <>
    {user.permissions.includes("agency.manage") && <Command icon={Plus} {...command} primary label={t("addAgency")}
      inputs={[text("name", t("name")), {
        key: "agency_type", label: t("agencyType"), limit: 16, schema: z.enum(types),
        choices: types.map(code => ({ value: code, label: t(code) })),
      }]} run={async values => {
        await api.create({ name: value(values, "name"), agency_type: z.enum(types).parse(values.agency_type) });
        return t("done");
      }} />}
    <Results locale={locale} query={query} empty={!rows?.length}>
      {rows?.map(row => <RecordRow key={row.id} icon={Landmark} label={row.name}
        expanded={selected === row.id} toggle={() => { select(selected === row.id ? undefined : row.id); }}>
        {selected === row.id && query.isSuccess && <Agency {...props} id={row.id} loading={query.isFetching}
          parents={rows.filter(parent => parent.id !== row.id && parent.is_active)} />}
      </RecordRow>)}
    </Results>
  </>;
}

type Labels = Partial<Record<string, Parameters<AdminProps["locale"]["t"]>[0]>>;
const actions: Labels = {
  INSERT: "auditInsert", UPDATE: "auditUpdate", DELETE: "auditDelete", LOGIN_SUCCEEDED: "auditLogin", MFA_ENABLED: "auditMfa",
  LOGIN_FAILED: "auditLoginFailed", LOCKED_OUT: "auditLocked", LOGGED_OUT: "auditLogout", SESSIONS_REVOKED: "auditRevoked",
  REFRESH_REUSED: "auditReuse", PASSWORD_RESET_REQUESTED: "auditResetRequested", PASSWORD_RESET: "auditReset",
  INVITATION_SENT: "auditInviteSent", INVITATION_ACCEPTED: "auditInviteAccepted", MFA_DISABLED: "auditMfaOff",
  MFA_FAILED: "auditMfaFailed", PERMISSION_DENIED: "auditDenied", CITIZEN_BLOCKED: "citizenBlockedStatus", CITIZEN_UNBLOCKED: "citizenUnblockedStatus",
};
const tables: Labels = {
  role_permissions: "auditPermissions", team_members: "auditMembers", incident_agencies: "participants", mission_assignments: "assignments",
  building_assessments: "auditAssessments", cost_profile_unit_rates: "estimateRates", cost_profile_repair_ratios: "estimateRatios",
  compound_alerts: "compoundAlerts", infrastructure_assets: "assets", citizen_requests: "auditCitizenRequests", citizens: "auditCitizens",
  report_shares: "auditShares", routes: "auditRoutes", incident_assignments: "roster",
  security: "auditSecurity", users: "users", teams: "teams", vehicles: "vehicles", incidents: "incidents", missions: "missions",
  reports: "reports", hazards: "hazards", zones: "zones", facilities: "facilities", agencies: "agencies", cost_profiles: "costProfiles",
  ai_models: "aiModels", hazard_rules: "hazardRules", assistance_cases: "cases", sos_alerts: "sosAlerts", buildings: "buildings",
};

function auditKey(labels: Labels, code: string) {
  return Object.hasOwn(labels, code) ? labels[code] ?? "UNKNOWN" : "UNKNOWN";
}

export function Audit({ locale, api }: AdminProps) {
  const query = api.useAudit();
  const rows = query.data?.pages.flatMap(page => page.items);
  return <Results shape="audit" locale={locale} query={query} empty={!rows?.length}>
    <div className="max-block-144 min-inline-0 overflow-auto rounded-lg border border-border" tabIndex={0} role="region" aria-label={locale.t("audit")}>
      <table className="inline-full table-fixed" aria-label={locale.t("audit")}>
        <thead className="text-fg-muted">
          <tr>
            <th scope="col">{locale.t("auditAction")}</th>
            <th scope="col">{locale.t("auditRecord")}</th>
            <th scope="col">{locale.t("auditWhen")}</th>
          </tr>
        </thead>
        <tbody>
          {rows?.map(row => <tr key={row.id} className="border-bs border-border hover:bg-field">
            <td><div className="flex min-inline-0 items-center gap-2 font-medium">
              <History aria-hidden className="hidden block-4 inline-4 shrink-0 text-accent @xl:block" />
              <bdi className="min-inline-0 wrap-anywhere">{locale.t(auditKey(actions, row.action))}</bdi>
            </div></td>
            <td><bdi>{locale.t(auditKey(tables, row.entity_table))}</bdi>
              {row.entity_id && <bdi title={row.entity_id} className="block font-mono text-xs text-fg-muted">{row.entity_id.slice(-8)}</bdi>}
            </td>
            <td><time className="tabular-nums text-fg-muted" dateTime={row.created_at}>{new Date(row.created_at).toLocaleString(locale.locale, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" })}</time></td>
          </tr>)}
        </tbody>
      </table>
    </div>
  </Results>;
}

const Prices = lazy(() => import("./prices"));
const Models = lazy(() => import("./models"));
const Rules = lazy(() => import("./rules"));
const Facilities = lazy(() => import("./facilities"));
const Citizens = lazy(() => import("./citizens"));

const panelIcons = { costProfiles: Calculator, aiModels: Cpu, hazardRules: ShieldAlert, citizenModeration: ShieldCheck, facilities: Hospital, agencies: Landmark, users: Users, audit: History, teams: UsersRound, vehicles: Truck };
type Panel = "costProfiles" | "aiModels" | "hazardRules" | "citizenModeration" | "facilities" | "agencies" | "users" | "audit" | "teams" | "vehicles";
export function Administration({ user, locale, client, supplemental = false }: Omit<AdminProps, "api"> & { client: Gateway; supplemental?: boolean }) {
  const { t } = locale;
  const [panel, select] = useState<Panel>();
  const [api] = useState(() => directory(client, user));
  const [resources] = useState(() => teams(client, user));
  const people = user.permissions.includes("user.manage");
  const teamsAllowed = user.permissions.includes("team.manage");
  const props = { user, locale, api };
  const platform = user.permissions.includes("agency.manage");
  const rules = user.role_code === "PLATFORM_ADMIN" && user.permissions.includes("rule.manage");
  const models = user.role_code === "PLATFORM_ADMIN" && user.permissions.includes("model.manage");
  const moderation = user.role_code === "PLATFORM_ADMIN" && user.permissions.includes("citizen.block");
  const pricing = user.permissions.includes("cost.edit_profile");
  const permitted: Panel[] = [...(pricing ? ["costProfiles"] as const : []), ...(models ? ["aiModels"] as const : []), ...(rules ? ["hazardRules"] as const : []), ...(moderation ? ["citizenModeration"] as const : []), ...(people ? ["agencies", "users"] as const : []), ...(platform ? ["audit"] as const : []),
    ...(teamsAllowed ? ["teams", "vehicles", "facilities"] as const : [])];
  const panels = permitted.filter(name => !supplemental || name === "costProfiles" || name === "facilities" || name === "hazardRules" || name === "aiModels" || name === "citizenModeration");
  if (!panels.length) return null;
  return <RecoveryBoundary locale={locale}>
    <section id="administration" tabIndex={-1} data-panel="" className="grid min-inline-0 gap-4 border-bs border-border pbs-6" aria-label={t("administration")}>
      <h2 className="flex items-center gap-3 text-2xl font-semibold tracking-tight"><SlidersHorizontal aria-hidden className="block-6 inline-6 shrink-0 text-accent" />{t("administration")}</h2>
      <div data-segments="" className="flex flex-wrap gap-1">
        {panels.map(name => <Action icon={panelIcons[name]} key={name} pressed={panel === name} variant={panel === name ? "primary" : "secondary"} label={t(name)}
          onPress={() => { select(name); }} />)}
      </div>
      {panel === "agencies" && people && <Agencies {...props} />}
      {panel === "users" && people && <People {...props} />}
      {panel === "audit" && platform && <Audit {...props} />}
      {panel === "teams" && teamsAllowed && <TeamsPanel user={user} locale={locale} api={resources} directory={api} />}
      {panel === "vehicles" && teamsAllowed && <VehiclesPanel user={user} locale={locale} api={resources} directory={api} />}
      {panel === "facilities" && teamsAllowed && <Suspense fallback={<Skeleton shape="rows" label={t("loading")} />}>
        <Facilities client={client} locale={locale} user={user} />
      </Suspense>}
      {panel === "hazardRules" && rules && <Suspense fallback={<Skeleton shape="rows" label={t("loading")} />}>
        <Rules client={client} locale={locale} user={user} />
      </Suspense>}
      {panel === "costProfiles" && pricing && <Suspense fallback={<Skeleton shape="rows" label={t("loading")} />}>
        <Prices client={client} locale={locale} user={user} />
      </Suspense>}
      {panel === "aiModels" && models && <Suspense fallback={<Skeleton shape="rows" label={t("loading")} />}>
        <Models client={client} user={user} locale={locale} />
      </Suspense>}
      {panel === "citizenModeration" && moderation && <Suspense fallback={<Skeleton shape="rows" label={t("loading")} />}>
        <Citizens client={client} user={user} locale={locale} />
      </Suspense>}
    </section>
  </RecoveryBoundary>;
}
