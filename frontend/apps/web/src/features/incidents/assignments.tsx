import { useState } from "react";
import { z } from "zod";
import { lifecycle, teams, type Missions } from "@rescuevision/api";
import { Command, Invalid, type Input } from "@rescuevision/ui";
import { fill, useCommand } from "../common";
import type { Locale, Props } from "./manage";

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
  const crews = resources.useTeams().data?.pages.flatMap(page => page.items) ?? [];
  const fleet = resources.useVehicles().data?.pages.flatMap(page => page.items) ?? [];
  const name = (list: { id: string; name: string }[], id: string | null) => id ? list.find(row => row.id === id)?.name ?? id : t("unset");
  const vehicles = fleet.map(row => ({ id: row.id, name: row.call_sign }));
  const active = (row: Assignment) => row.released_at === null && row.response !== "DECLINED";
  return <section className="grid gap-2" aria-label={t("assignments")}>
    <h4 className="font-semibold">{t("assignments")}</h4>
    <ul className="grid gap-2">{rows.map(row => <li key={row.id} className="grid gap-1">
      <bdi className="wrap-anywhere">{fill(t("assignee"), { user: row.user_id ?? t("unset"), team: name(crews, row.team_id),
        vehicle: name(vehicles, row.vehicle_id) })}</bdi>
      <p>{t(row.response)}{row.released_at && " · "}{row.released_at && t("released")}</p>
      {assigner && active(row) && <Command {...command} label={t("releaseAssignment")} run={async () => {
        await api.release(mission.id, row.id);
        return t("done");
      }} />}
    </li>)}</ul>
    {assigner && (mission.status === "PLANNED" || mission.status === "ASSIGNED") && <Command {...command} label={t("assign")}
      inputs={[chooser(t, "team_id", t("team"), crews),
        { key: "user_id", label: t("responderId"), limit: 36, schema: optional }, chooser(t, "vehicle_id", t("vehicle"), vehicles)]}
      run={async values => {
        const id = (key: string) => values[key] ? z.uuid().parse(values[key]) : null;
        const [team_id, user_id, vehicle_id] = [id("team_id"), id("user_id"), id("vehicle_id")];
        if ((team_id === null) === (user_id === null)) throw new Invalid({ team_id: t("teamOrResponder"), user_id: t("teamOrResponder") });
        await api.assign(mission.id, { team_id, user_id, vehicle_id });
        return t("done");
      }} />}
  </section>;
}
