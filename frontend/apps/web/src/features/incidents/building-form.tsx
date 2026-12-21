import { Pencil, Plus } from "lucide-react";
import { z } from "zod";
import type { components } from "@rescuevision/api";
import type { Buildings } from "@rescuevision/api/src/buildings";
import { Command, Invalid, type Input } from "@rescuevision/ui";
import { ascii, useCommand } from "../common";
import { edges, ring, type Locale } from "./manage";

export const occupancy = z.enum(["RESIDENTIAL", "COMMERCIAL", "HOSPITAL", "SCHOOL", "GOVERNMENT", "INDUSTRIAL", "RELIGIOUS", "UNKNOWN"]);
export const material = z.enum(["REINFORCED_CONCRETE", "MASONRY", "STEEL", "WOOD", "UNKNOWN"]);
export const floors = z.preprocess(ascii, z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.int().min(1).max(200)));
const occupants = z.preprocess(ascii, z.string().regex(/^\d{1,7}$/).transform(Number).pipe(z.int().min(0).max(1000000)));
const height = z.preprocess(ascii, z.string().regex(/^\d{1,4}(\.\d{1,6})?$/).transform(Number).pipe(z.number().positive().max(1000)));
const optional = (schema: z.ZodType) => z.union([z.literal(""), schema]);

export function buildingChoices(t: Locale["t"]): Input[] {
  return [
    { key: "occupancy", label: t("buildingUse"), schema: occupancy, limit: 16,
      choices: occupancy.options.map(value => ({ value, label: t(value === "RESIDENTIAL" ? "buildingHome" : value) })) },
    { key: "construction", label: t("buildingMaterial"), schema: material, limit: 24,
      choices: material.options.map(value => ({ value, label: t(value) })) },
  ];
}
type Attributes = components["schemas"]["BuildingEdit"];
export function BuildingForm({ api, locale, row }: { api: Buildings; locale: Locale; row?: Attributes & { id: string } }) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  return <>
    <p>{t(row ? "buildingPatch" : "buildingLimits")}</p>
    <Command icon={row ? Pencil : Plus} {...command} label={t(row ? "buildingEdit" : "buildingAdd")} inputs={[
    ...(!row ? edges(t) : []),
    ...buildingChoices(t).map(input => ({ ...input, schema: optional(input.schema) })),
    { key: "floors", label: t("buildingFloors"), limit: 3, schema: optional(floors) },
    { key: "height_m", label: t("buildingHeight"), limit: 11, schema: optional(height) },
    { key: "est_occupants", label: t("buildingOccupants"), limit: 7, schema: optional(occupants) },
    { key: "address", label: t("buildingAddress"), limit: 300, schema: optional(z.string().trim().min(1).max(300)) },
  ]} run={async values => {
    const body: Attributes = {};
    if (values.floors) body.floors = floors.parse(values.floors);
    if (values.height_m) body.height_m = height.parse(values.height_m);
    if (values.est_occupants) body.est_occupants = occupants.parse(values.est_occupants);
    if (values.occupancy) body.occupancy = occupancy.parse(values.occupancy);
    if (values.construction) body.construction = material.parse(values.construction);
    if (values.address) body.address = values.address.trim();
    if (row) {
      if (!Object.keys(body).length) throw new Invalid({ floors: t("caseUnchanged") });
      await api.edit(row.id, body);
    } else {
      const result = await api.create({ ...body, footprint: { type: "Polygon", coordinates: [ring(t, values)] } });
      return t("done") + " · " + result.id;
    }
    return t("done");
  }} /></>;
}
