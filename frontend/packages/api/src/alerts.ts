import { viewport } from "./positions";
import { z } from "zod";
import type { Gateway } from "./client";
import { alertTransition, compoundAlert, compoundDetail, resolution } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import { useScopeChanges } from "./lifecycle";
import type { Scope } from "./pages";
import { checked, scoped, uuid } from "./rows";

type Model = components["schemas"];
type Status = Model["AlertDetail"]["status"];
const detail = compoundDetail.and(z.object({ closed_segments: z.array(z.int().positive()) }));
const transition = (id: string, status: Status) => alertTransition.and(z.object({
  alert_id: z.literal(id), status: z.literal(status), reopened: z.int().nonnegative().optional(),
}));

export function alerts(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const at = (id: string) => ({ params: { path: { ...path, alert_id: uuid(id) } } });
  const { useRows, useOne } = scoped([{ ...scope, incident }, "alerts"], 0, scope.channel === "mobile");
  return {
    useChanges: () => useScopeChanges(scope),
    useAlerts: (status: Status, bbox?: string) => useRows(bbox ? status + ":" + bbox : status, compoundAlert.and(z.object({ status: z.literal(status) })), (query, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/alerts", { params: { path, query: { ...query, status, bbox: viewport.optional().parse(bbox) } }, signal })),
    useDetail: (id: string) => useOne("detail", id, detail, (alert, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/alerts/{alert_id}", { ...at(alert), signal })),
    async acknowledge(id: string) {
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/alerts/{alert_id}/acknowledge", at(id));
      return checked(transition(id, "ACKNOWLEDGED"), data);
    },
    async resolve(id: string, body: Model["rescuevision_api__hazards__schemas__Resolution"]) {
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/alerts/{alert_id}/resolve",
        { ...at(id), body: checked(resolution, body) });
      return checked(transition(id, body.false_alarm ? "FALSE_ALARM" : "RESOLVED"), data);
    },
  };
}
export type Alerts = ReturnType<typeof alerts>;

// HZ-17 is an actor-wide feed. Poll only while the tab is visible, independently
// of the currently selected incident's event stream.
export function useActiveAlerts(client: Gateway, scope: Scope) {
  const { useRows } = scoped([scope, "activeAlerts"]);
  return useRows("active", compoundAlert.and(z.object({
    status: z.literal("ACTIVE"), incident_id: z.uuid(), incident_name: z.string().min(1),
  })), (query, signal) => client.GET("/api/v1/alerts/active", { params: { query }, signal }), true, 30_000);
}
