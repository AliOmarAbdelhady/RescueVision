import { useInfiniteQuery, type InfiniteData } from "@tanstack/react-query";
import { ApiError } from "./problem";
import type { Gateway } from "./client";
import { assignment, history, mission, missionDetail, receipt } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import { bounds, useCursorReset, type Scope } from "./pages";
import { checked, scoped, uuid } from "./rows";

type Model = components["schemas"];

type Detail = Model["rescuevision_api__incidents__mission_models__Detail"];
function combine<T extends Pick<Detail, "assignments" | "status" | "agency_id" | "active_route_id">>({ pages }: InfiniteData<T>) {
  const first = pages[0];
  if (!first) throw new ApiError(0);
  const assignments = pages.flatMap(page => page.assignments);
  const ids = new Set(assignments.map(row => row.id));
  if (ids.size !== assignments.length || pages.some(page => page.status !== first.status ||
      page.active_route_id !== first.active_route_id || page.agency_id !== first.agency_id)) {
    throw new ApiError(0);
  }
  return { ...first, assignments };
}

// INC-13 and INC-15 to INC-19, keyed under the incident scope so live mission events refresh them.
export function missions(client: Gateway, scope: Scope, incident: string) {
  const { useRows } = scoped([{ ...scope, incident }, "missions"]);
  const at = (mission_id: string) => ({ path: { incident_id: uuid(incident), mission_id: uuid(mission_id) } });
  return {
    useMissions: () => useRows("all", mission, (query, signal) => client.GET("/api/v1/incidents/{incident_id}/missions",
      { params: { path: { incident_id: uuid(incident) }, query }, signal })),
    useMission(id: string) {
      const queryKey = [{ ...scope, incident }, "missions", "detail", id];
      const result = useInfiniteQuery({
        queryKey, retry: false, initialPageParam: undefined as string | undefined,
        queryFn: async ({ pageParam, signal }) => {
          const query = bounds.parse({ cursor: pageParam });
          const { data } = await client.GET("/api/v1/incidents/{incident_id}/missions/{mission_id}",
            { params: { ...at(id), query }, signal });
          const page = checked(missionDetail, data);
          if (page.id !== id || page.incident_id !== incident || page.assignments.length > query.limit ||
            page.assignments.some(row => row.mission_id !== id)) throw new ApiError(0);
          if (page.next_cursor !== null) {
            if (!page.next_cursor || page.next_cursor === pageParam) throw new ApiError(0);
            bounds.parse({ cursor: page.next_cursor });
          }
          return page;
        },
        getNextPageParam: last => last.next_cursor, select: data => combine(data),
      });
      useCursorReset(queryKey, result.isFetchNextPageError, result.error);
      return result;
    },
    useHistory: (id: string) => useRows("history/" + id, history, (query, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/missions/{mission_id}/history", { params: { ...at(id), query }, signal })),
    create: async (body: Model["Create"]) => checked(mission, (await client.POST("/api/v1/incidents/{incident_id}/missions",
      { params: { path: { incident_id: uuid(incident) } }, body })).data),
    edit: async (id: string, body: Model["rescuevision_api__incidents__mission_models__Edit"]) => checked(mission,
      (await client.PATCH("/api/v1/incidents/{incident_id}/missions/{mission_id}", { params: at(id), body })).data),
    // The caller keeps one key per intended change and reuses it on retry (B5).
    status: async (id: string, body: Model["StatusChange"], key: string) => checked(receipt, (await client.POST(
      "/api/v1/incidents/{incident_id}/missions/{mission_id}/status",
      { params: { ...at(id), header: { "Idempotency-Key": key } }, body })).data),
    assign: async (id: string, body: Model["Assign"]) => checked(assignment, (await client.POST(
      "/api/v1/incidents/{incident_id}/missions/{mission_id}/assignments", { params: at(id), body })).data),
    release: async (id: string, assignment_id: string) => checked(receipt, (await client.POST(
      "/api/v1/incidents/{incident_id}/missions/{mission_id}/assignments/{assignment_id}/release",
      { params: { path: { ...at(id).path, assignment_id: uuid(assignment_id) } } })).data),
  };
}
export type Missions = ReturnType<typeof missions>;
