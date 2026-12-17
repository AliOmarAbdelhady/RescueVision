import { z } from "zod";
import type { Gateway } from "./client";
import type { components } from "./generated/openapi";
import { priceCreate, priceDetail, pricePatch, priceRow } from "./generated/pricing.gen";
import { useScopeChanges } from "./lifecycle";
import type { Scope } from "./pages";
import { checked, scoped, uuid } from "./rows";

export const rate = z.string().regex(/^\d{1,10}(\.\d{1,2})?$/);
export const ratio = z.string().regex(/^(0(\.\d{1,3})?|1(\.0{1,3})?)$/);
export const currency = z.string().regex(/^[A-Z]{3}$/);
const summary = priceRow.and(z.object({ currency, valid_from: z.iso.date() }));
const detail = priceDetail.and(summary).and(z.object({
  unit_rates: z.array(z.object({ cost_per_m2_low: rate, cost_per_m2_high: rate })
    .refine(r => Number(r.cost_per_m2_low) <= Number(r.cost_per_m2_high))).max(40),
  repair_ratios: z.array(z.object({ ratio_low: ratio, ratio_high: ratio })
    .refine(r => Number(r.ratio_low) <= Number(r.ratio_high))).max(5),
}));
export function prices(client: Gateway, scope: Scope) {
  const { useRows, useOne } = scoped([scope, "prices"], 0);
  return {
    useChanges: () => useScopeChanges(scope),
    useList: () => useRows("profiles", summary, (query, signal) =>
      client.GET("/api/v1/cost-profiles", { params: { query }, signal })),
    useDetail: (id: string) => useOne("detail", id, detail, (profile_id, signal) =>
      client.GET("/api/v1/cost-profiles/{profile_id}", { params: { path: { profile_id } }, signal })),
    async create(input: components["schemas"]["NewProfile"]) {
      const { data } = await client.POST("/api/v1/cost-profiles", { body: checked(priceCreate, input) });
      return checked(detail, data);
    },
    async edit(id: string, input: components["schemas"]["UpdateProfile"]) {
      const { data } = await client.PATCH("/api/v1/cost-profiles/{profile_id}", {
        params: { path: { profile_id: uuid(id) } }, body: checked(pricePatch, input),
      });
      return checked(detail.and(z.object({ id: z.literal(id) })), data);
    },
  };
}
export type Prices = ReturnType<typeof prices>;
