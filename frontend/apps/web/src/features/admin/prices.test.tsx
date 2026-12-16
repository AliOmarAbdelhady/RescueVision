// @vitest-environment jsdom
import { expect, test } from "vitest";
import { admin, locale, page, problem, setup, teamId } from "./admin-fixture";
const actor = { ...admin, permissions: ["cost.edit_profile"] };
const { t } = locale;
const row = { id: teamId, name: "Profile A", region: "Alexandria", currency: "EGP", valid_from: "2026-12-01", source: "Local" };
const detail = { ...row, unit_rates: [], repair_ratios: [] };
test("price administration requires permission", () => {
  expect(setup(() => page([])).view.queryByText(t("costProfiles"))).toBeNull();
});
test.each(["denied", "oversize", "inverted"])("blocked profile detail: %s", async mode => {
  const entry = { damage_grade: "MAJOR", ratio_low: "0.5", ratio_high: mode === "inverted" ? "0.1" : "0.8" };
  const { click, view } = setup(req => !req.url.endsWith(teamId) ? page([row]) : mode === "denied" ?
    problem("permission_denied", 403) : Response.json({ ...detail, repair_ratios: Array.from({ length: mode === "oversize" ? 6 : 1 }, () => entry) }), actor);
  await click(t("costProfiles"));
  await click(row.name);
  await view.findByRole("alert");
  expect(view.queryByText(t("profileEdit"))).toBeNull();
});
test("create metadata with an ISO date and currency", async () => {
  const { click, person, view, writes } = setup(req => req.method === "GET" ? page([]) : Response.json(detail), actor);
  await click(t("costProfiles"));
  await click(t("profileCreate"));
  for (const [key, val] of [["name", row.name], ["region", row.region], ["validFrom", row.valid_from],
    ["currency", row.currency], ["priceSource", row.source]] as const) await person.type(view.getByLabelText(t(key)), val);
  await click(t("continueAction"));
  expect(await writes[0]?.json()).toEqual({ ...row, id: undefined });
});
test.each([true, false])("upsert only one bounded pricing entry, repair %s", async repair => {
  const { click, view, person, writes } = setup(req => req.url.endsWith(teamId) ? Response.json(detail) : page([row]), actor);
  await click(t("costProfiles"));
  await click(row.name);
  await click(t(repair ? "priceRatio" : "priceRate"));
  if (repair) await person.selectOptions(view.getByLabelText(t("damageGrade")), "MAJOR");
  else {
    await person.selectOptions(view.getByLabelText(t("buildingUse")), "SCHOOL");
    await person.selectOptions(view.getByLabelText(t("buildingMaterial")), "WOOD");
  }
  await person.type(view.getByLabelText(t("priceLow")), "٠.٥");
  const high = view.getByLabelText(t("priceHigh"));
  await person.type(high, "1.001");
  await click(t("continueAction"));
  await view.findByText(t("invalidField"));
  await person.clear(high);
  await person.type(high, "0.1");
  await click(t("continueAction"));
  await view.findByText(t("priceOrder"));
  expect(writes).toHaveLength(0);
  await person.clear(high);
  await person.type(high, "0.75");
  await click(t("continueAction"));
  expect(await writes[0]?.json()).toEqual(repair ?
    { repair_ratios: [{ damage_grade: "MAJOR", ratio_low: "0.5", ratio_high: "0.75" }] } :
    { unit_rates: [{ occupancy: "SCHOOL", construction: "WOOD", cost_per_m2_low: "0.5", cost_per_m2_high: "0.75" }] });
});
