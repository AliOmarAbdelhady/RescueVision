import { z } from "zod";
import type { Gateway } from "./client";
import { hazardRule } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import { useScopeChanges } from "./lifecycle";
import type { Scope } from "./pages";
import { checked, scoped, uuid } from "./rows";

type Model = components["schemas"];
export type Rule = Model["Rule"];
export const hazardsForRules = ["FLOOD_WATER", "FIRE", "SMOKE", "DOWNED_POWER_LINE", "GAS_LEAK",
  "COLLAPSE_RISK", "DEBRIS", "SINKHOLE", "CHEMICAL_SPILL"] as const;
export const assetsForRules = ["POWER_LINE", "TRANSFORMER", "SUBSTATION", "GAS_PIPELINE", "FUEL_STATION"] as const;
export const operands = { HAZARD: hazardsForRules, ASSET: assetsForRules, ROAD: ["ANY"] } as const;
export function matchesOperand(kind: Rule["secondary_kind"], types: string[]) {
  return types.length > 0 && new Set(types).size === types.length &&
    types.every(type => operands[kind].some(code => code === type));
}

const valid = hazardRule.and(z.object({ secondary_kind: z.enum(["HAZARD", "ASSET", "ROAD"]),
  secondary_types: z.array(z.string()) }).refine(row => matchesOperand(row.secondary_kind, row.secondary_types)));

export function hazardRules(client: Gateway, scope: Scope) {
  const { useRows } = scoped([scope, "hazard-rules"]);
  return {
    useChanges: () => useScopeChanges(scope),
    useList: () => useRows("list", valid, (query, signal) => client.GET("/api/v1/hazard-rules", { params: { query }, signal })),
    async create(body: Model["RuleInput"]) {
      const { data } = await client.POST("/api/v1/admin/hazard-rules", { body });
      return checked(valid.and(z.object({ code: z.literal(body.code) })), data);
    },
    async edit(id: string, body: Model["RulePatch"]) {
      const { data } = await client.PATCH("/api/v1/admin/hazard-rules/{rule_id}", { params: { path: { rule_id: uuid(id) } }, body });
      return checked(valid.and(z.object({ id: z.literal(id) })), data);
    },
  };
}
