import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import type { Profile } from "./account";
import type { Gateway } from "./client";
import { member, person, team, teamCreate, vehicle, vehicleCreate } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import { checked, scoped, uuid } from "./rows";

type Model = components["schemas"];

// ID-25 to ID-34. Writes need team.manage (agency manager or platform admin); the server decides.
export function teams(client: Gateway, user: Profile) {
  const base = ["teams", user.id, user.agency?.id ?? null] as const;
  const { useRows } = scoped(base);
  // An agency manages its own crews. A shared incident also makes partner crews readable; they are not listed here.
  const member_path = (team_id: string, user_id: string) => ({ params: { path: { team_id: uuid(team_id), user_id: uuid(user_id) } } });
  return {
    useChanges() {
      const cache = useQueryClient();
      return () => cache.invalidateQueries({ queryKey: base });
    },
    useTeams: (agency_id = user.agency?.id) => useRows(agency_id ? "teams/" + agency_id : "teams", team, (query, signal) =>
      client.GET("/api/v1/teams", { params: { query: { ...query, ...(agency_id ? { agency_id: uuid(agency_id) } : {}) } }, signal })),
    useVehicles: (agency_id = user.agency?.id) => useRows(agency_id ? "vehicles/" + agency_id : "vehicles", vehicle, (query, signal) =>
      client.GET("/api/v1/vehicles", { params: { query: { ...query, ...(agency_id ? { agency_id: uuid(agency_id) } : {}) } }, signal })),
    useResponders: (agency: string) => {
      const agency_id = uuid(agency);
      const filters = { agency_id, role_code: "FIELD_RESPONDER", status: "ACTIVE", on_team: false } as const;
      return useRows("available/" + agency_id, person.and(z.object({
        agency_id: z.literal(agency_id), role_code: z.literal(filters.role_code), status: z.literal(filters.status),
      })), (query, signal) => client.GET("/api/v1/users", { params: { query: { ...query, ...filters } }, signal }));
    },
    useMembers: (team_id: string) => useRows("members/" + team_id, member, (query, signal) =>
      client.GET("/api/v1/teams/{team_id}/members", { params: { path: { team_id: uuid(team_id) }, query }, signal })),
    createTeam: async (body: Model["TeamCreate"]) => checked(team, (await client.POST("/api/v1/teams", { body: checked(teamCreate, body) })).data),
    editTeam: async (team_id: string, body: Model["TeamEdit"]) => checked(team,
      (await client.PATCH("/api/v1/teams/{team_id}", { params: { path: { team_id: uuid(team_id) } }, body })).data),
    addMember: async (team_id: string, body: Model["AddMember"]) => checked(member, (await client.POST(
      "/api/v1/teams/{team_id}/members", { params: { path: { team_id: uuid(team_id) } }, body })).data),
    lead: async (team_id: string, user_id: string, is_leader: boolean) => checked(member, (await client.PATCH(
      "/api/v1/teams/{team_id}/members/{user_id}", { ...member_path(team_id, user_id), body: { is_leader } })).data),
    remove: async (team_id: string, user_id: string) => checked(member,
      (await client.POST("/api/v1/teams/{team_id}/members/{user_id}/remove", member_path(team_id, user_id))).data),
    createVehicle: async (body: Model["VehicleCreate"]) =>
      checked(vehicle, (await client.POST("/api/v1/vehicles", { body: checked(vehicleCreate, body) })).data),
    editVehicle: async (vehicle_id: string, body: Model["VehicleEdit"]) => checked(vehicle, (await client.PATCH(
      "/api/v1/vehicles/{vehicle_id}", { params: { path: { vehicle_id: uuid(vehicle_id) } }, body })).data),
  };
}
export type Teams = ReturnType<typeof teams>;
