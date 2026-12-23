import { UserRoundMinus, UserRoundPlus } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { ApiError, lifecycle, teams, type Missions } from "@rescuevision/api";
import { Skeleton, Command, Invalid, type Input } from "@rescuevision/ui";
import { useCommand } from "../common";
import { pick, type Locale, type Props } from "./manage";
import { MissingPeople } from "./roster";
import { RowGhost } from "../ghosts";

type Detail = Awaited<ReturnType<Missions["edit"]>>;
interface Assignment { id: string; team_id: string | null; user_id: string | null; vehicle_id: string | null;
  response: "PENDING" | "ACCEPTED" | "DECLINED"; released_at: string | null }
const optional = z.union([z.literal(""), z.uuid()]);

function chooser(t: Locale["t"], key: string, label: string, rows: { id: string; name: string }[]): Input {
  return { key, label, limit: 36, schema: optional, choices: [{ value: "", label: t("unset") }, ...rows.map(row => ({ value: row.id, label: row.name }))] };
}

// INC-20 and INC-22 for the owning agency's assigner; everyone else reads (W12).
export function Assignments(props: Props & { api: Missions; mission: Detail; rows: Assignment[]; manage: boolean }) {
  const { client, scope, user, locale, api, mission, rows, manage } = props;
  const { t } = locale;
  const [changes] = useState(() => lifecycle(client, scope));
  const [resources] = useState(() => teams(client, user));
  const command = useCommand({ api: changes, locale });
  const assigner = manage && user.permissions.includes("mission.assign");
  // Giving access is a separate permission and always a deliberate choice (docs/ingest-plan/02, rule 4).
  const grants = user.permissions.includes("incident.assign");
  const [missing, miss] = useState<string>();
  const teamsQuery = resources.useTeams();
  const vehiclesQuery = resources.useVehicles();
  const crews = teamsQuery.data?.pages.flatMap(page => page.items) ?? [];
  const fleet = vehiclesQuery.data?.pages.flatMap(page => page.items) ?? [];
  const name = (list: { id: string; name: string }[], id: string | null) => id && (list.find(row => row.id === id)?.name ?? id);
  const vehicles = fleet.map(row => ({ id: row.id, name: row.call_sign }));
  const active = (row: Assignment) => row.released_at === null && row.response !== "DECLINED";
  return <section className="grid gap-2" aria-label={t("assignments")}>
    <h4 className="font-semibold">{t("assignments")}</h4>
    {(teamsQuery.isLoading || vehiclesQuery.isLoading) && <Skeleton label={t("loading")}><RowGhost count={rows.length || 1} note="sm" /></Skeleton>}
    {!(teamsQuery.isLoading || vehiclesQuery.isLoading) && <ul className="grid">{rows.map(row => <li key={row.id} data-toolbar="" data-row="" className="flex min-inline-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="me-auto font-medium wrap-anywhere"><bdi>{[row.user_id, name(crews, row.team_id), name(vehicles, row.vehicle_id)].filter(Boolean).join(" · ") || t("unset")}</bdi></span>
      <p className="text-xs text-fg-muted">{t(row.response)}{row.released_at && " · "}{row.released_at && t("released")}</p>
      {assigner && active(row) && <Command icon={UserRoundMinus} destructive {...command} label={t("releaseAssignment")} run={async () => {
        await api.release(mission.id, row.id);
        return t("done");
      }} />}
    </li>)}</ul>}
    {assigner && (mission.status === "PLANNED" || mission.status === "ASSIGNED") && <Command icon={UserRoundPlus} {...command} label={t("assign")}
      inputs={[chooser(t, "team_id", t("team"), crews),
        { key: "user_id", label: t("responderId"), limit: 36, schema: optional }, chooser(t, "vehicle_id", t("vehicle"), vehicles),
        ...(grants ? [pick(t, "grant_access", t("grantMissing"), ["no", "yes"], "no")] : [])]}
      run={async values => {
        const id = (key: string) => values[key] ? z.uuid().parse(values[key]) : null;
        const [team_id, user_id, vehicle_id] = [id("team_id"), id("user_id"), id("vehicle_id")];
        if ((team_id === null) === (user_id === null)) throw new Invalid({ team_id: t("teamOrResponder"), user_id: t("teamOrResponder") });
        miss(undefined);
        try {
          await api.assign(mission.id, { team_id, user_id, vehicle_id, grant_access: grants && values.grant_access === "yes" });
        } catch (error) {
          if (grants && team_id && error instanceof ApiError && error.code === "assignee_access_missing") miss(team_id);
          throw error;
        }
        return t("done");
      }} />}
    {missing && <MissingPeople key={missing} client={client} scope={scope} locale={locale} incident={mission.incident_id} team={missing} />}
  </section>;
}
