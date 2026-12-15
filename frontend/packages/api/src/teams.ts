import { useQueryClient } from "@tanstack/react-query";
import type { Profile } from "./account";
import type { Gateway } from "./client";
import { member, team, vehicle } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import { checked, scoped, uuid } from "./rows";

type Model = components["schemas"];

// ID-25 to ID-34. Writes need team.manage and an agency (OD-10); the server decides.
export function teams(client: Gateway, user: Profile) {
  const base = ["teams", user.id, user.agency?.id ?? null] as const;
  const { useRows } = scoped(base);
  const member_path = (team_id: string, user_id: string) => ({ params: { path: { team_id: uuid(team_id), user_id: uuid(user_id) } } });
  return {
    useChanges() {
      const cache = useQueryClient();
      return () => cache.invalidateQueries({ queryKey: base });
    },
    useTeams: () => useRows("teams", team, (query, signal) => client.GET("/api/v1/teams", { params: { query }, signal })),
    useVehicles: () => useRows("vehicles", vehicle,
      (query, signal) => client.GET("/api/v1/vehicles", { params: { query }, signal })),
    useMembers: (team_id: string) => useRows("members/" + team_id, member, (query, signal) =>
      client.GET("/api/v1/teams/{team_id}/members", { params: { path: { team_id: uuid(team_id) }, query }, signal })),
    createTeam: async (body: Model["TeamCreate"]) => checked(team, (await client.POST("/api/v1/teams", { body })).data),
    editTeam: async (team_id: string, body: Model["TeamEdit"]) => checked(team,
      (await client.PATCH("/api/v1/teams/{team_id}", { params: { path: { team_id: uuid(team_id) } }, body })).data),
    addMember: async (team_id: string, body: Model["AddMember"]) => checked(member, (await client.POST(
      "/api/v1/teams/{team_id}/members", { params: { path: { team_id: uuid(team_id) } }, body })).data),
    lead: async (team_id: string, user_id: string, is_leader: boolean) => checked(member, (await client.PATCH(
      "/api/v1/teams/{team_id}/members/{user_id}", { ...member_path(team_id, user_id), body: { is_leader } })).data),
    remove: async (team_id: string, user_id: string) => checked(member,
      (await client.POST("/api/v1/teams/{team_id}/members/{user_id}/remove", member_path(team_id, user_id))).data),
    createVehicle: async (body: Model["VehicleCreate"]) =>
      checked(vehicle, (await client.POST("/api/v1/vehicles", { body })).data),
    editVehicle: async (vehicle_id: string, body: Model["VehicleEdit"]) => checked(vehicle, (await client.PATCH(
      "/api/v1/vehicles/{vehicle_id}", { params: { path: { vehicle_id: uuid(vehicle_id) } }, body })).data),
  };
}
export type Teams = ReturnType<typeof teams>;
