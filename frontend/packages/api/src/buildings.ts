import { assessmentReview, assessmentResult } from "./generated/imagery.gen";
import { useScopeChanges } from "./lifecycle";
import { buildingCreate, buildingEdit } from "./generated/imagery.gen";
import type { components } from "./generated/openapi";
import { evidence } from "./evidence";
import { assessmentRow, buildingImage } from "./generated/imagery.gen";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { Gateway } from "./client";
import { buildingRow, damageRow } from "./generated/imagery.gen";
import { polygon } from "./layers";
import type { Scope } from "./pages";
import { viewport } from "./positions";
import { checked, scoped, uuid } from "./rows";

export const footprint = polygon.max(50).refine(rings => rings.reduce((n, ring) => n + ring.length, 0) <= 10000);
const number = z.int().nonnegative();
const summary = z.array(damageRow.and(z.object({ count: number, confirmed: number, pending: number })
  .refine(row => row.confirmed + row.pending <= row.count))).max(5);
export function buildings(client: Gateway, scope: Scope, incident: string) {
  const path = { incident_id: uuid(incident) };
  const base = [{ ...scope, incident }, "buildings"];
  const row = buildingRow.and(z.object({ incident_id: z.literal(incident), area_m2: z.number().positive(),
    footprint: z.object({ coordinates: footprint }), floors: z.int().min(1).max(200).nullable(),
    est_occupants: number.max(1000000).nullable(), height_m: z.number().positive().max(1000).nullable() }));
  const { useRows, useOne } = scoped(base, 0);
  return {
    useChanges: () => useScopeChanges(scope),
    async create(input: components["schemas"]["BuildingCreate"]) {
      const body = checked(buildingCreate.and(z.object({ footprint: z.object({ coordinates: footprint }) })), input);
      const { data } = await client.POST("/api/v1/incidents/{incident_id}/buildings", { params: { path }, body });
      return checked(row, data);
    },
    async edit(id: string, input: components["schemas"]["BuildingEdit"]) {
      const { data } = await client.PATCH("/api/v1/incidents/{incident_id}/buildings/{building_id}", {
        params: { path: { ...path, building_id: uuid(id) } }, body: checked(buildingEdit, input),
      });
      return checked(row.and(z.object({ id: z.literal(id) })), data);
    },
    original: evidence(client, scope, incident).original,
    useImagery: (id: string) => useQuery({ queryKey: [...base, "images", id], retry: false, gcTime: 0,
      queryFn: async ({ signal }) => {
        const { data } = await client.GET("/api/v1/incidents/{incident_id}/buildings/{building_id}/imagery", {
          params: { path: { ...path, building_id: uuid(id) } }, signal,
        });
        return checked(z.array(buildingImage.and(z.object({ phase: z.string() }))).max(2)
          .refine(rows => new Set(rows.map(i => i.phase)).size === rows.length), data);
      } }),
    async review(id: string, assessment: string, input: components["schemas"]["AssessmentReview"]) {
      const { data } = await client.POST(
        "/api/v1/incidents/{incident_id}/buildings/{building_id}/assessments/{assessment_id}/review", {
          params: { path: { ...path, building_id: uuid(id), assessment_id: uuid(assessment) } }, body: checked(assessmentReview, input),
        });
      return checked(assessmentResult.and(z.object({ assessment: z.object({ id: z.literal(assessment),
        building_id: z.literal(id), review_status: z.literal(input.decision), is_current: z.literal(input.decision !== "REJECTED"),
        damage_grade: input.damage_grade ? z.literal(input.damage_grade) : z.string(),
      }) })), data);
    },
    useAssessments: (id: string) => useRows("assessment:" + id,
      assessmentRow.and(z.object({ building_id: z.literal(id) })), (query, signal) =>
        client.GET("/api/v1/incidents/{incident_id}/buildings/{building_id}/assessments", {
          params: { path: { ...path, building_id: uuid(id) }, query }, signal,
        })),
    useBuildings: (area?: string) => useRows("list:" + (area ?? ""), row, (query, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/buildings", {
        params: { path, query: { ...query, bbox: viewport.optional().parse(area) } }, signal,
      })),
    useBuilding: (id: string) => useOne("detail", id, row, (building_id, signal) =>
      client.GET("/api/v1/incidents/{incident_id}/buildings/{building_id}", { params: { path: { ...path, building_id } }, signal })),
    useSummary: () => useQuery({ queryKey: [...base, "summary"], retry: false, gcTime: 0, queryFn: async ({ signal }) => {
      const { data } = await client.GET("/api/v1/incidents/{incident_id}/damage-summary", { params: { path }, signal });
      return checked(summary, data);
    } }),
  };
}
export type Buildings = ReturnType<typeof buildings>;
