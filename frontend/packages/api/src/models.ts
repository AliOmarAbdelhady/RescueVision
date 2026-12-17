import { z } from "zod";
import type { Gateway } from "./client";
import { modelRow } from "./generated/imagery.gen";
import type { components } from "./generated/openapi";
import { useScopeChanges } from "./lifecycle";
import type { Scope } from "./pages";
import { checked, scoped, uuid } from "./rows";

type Schema = components["schemas"];
export type Model = Schema["Model"];
export const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const scores = z.record(z.string().regex(/^[A-Za-z0-9_.-]{1,80}$/), z.number().min(-1e12).max(1e12))
  .refine(data => Object.keys(data).length > 0 && Object.keys(data).length <= 100);
export const datasets = z.array(z.string().trim().min(1).max(100)).max(20);
const valid = modelRow.and(z.object({ training_datasets: datasets, weights_sha256: digest.nullable(),
  metrics: z.record(z.string(), z.unknown()).nullable() }));

export function models(client: Gateway, scope: Scope) {
  const { useRows } = scoped([scope, "ai-models"], 0);
  const params = (id: string) => ({ path: { model_id: uuid(id) } });
  return {
    useChanges: () => useScopeChanges(scope),
    useList: () => useRows("list", valid, (query, signal) => client.GET("/api/v1/ai-models", { params: { query }, signal })),
    async register(body: Schema["Register"]) {
      const { data } = await client.POST("/api/v1/admin/ai-models", { body });
      return checked(valid.and(z.object({ name: z.literal(body.name), version: z.literal(body.version),
        task: z.literal(body.task), is_active: z.literal(false) })), data);
    },
    async update(id: string, body: Schema["Evidence"]) {
      const { data } = await client.PATCH("/api/v1/admin/ai-models/{model_id}", { params: params(id), body });
      return checked(valid.and(z.object({ id: z.literal(id), is_active: z.literal(false) })), data);
    },
    async activate(row: Model) {
      const { data } = await client.POST("/api/v1/admin/ai-models/{model_id}/activate", {
        params: { ...params(row.id), header: { "X-Model-Revision": row.revision } },
      });
      return checked(valid.and(z.object({ id: z.literal(row.id), is_active: z.literal(true),
        weights_sha256: z.literal(digest.parse(row.weights_sha256)), version: z.literal(row.version) })), data);
    },
  };
}
