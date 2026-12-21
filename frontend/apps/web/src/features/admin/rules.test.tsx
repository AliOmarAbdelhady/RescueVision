// @vitest-environment jsdom
import { expect, test } from "vitest";
import { admin, locale, page, problem, setup, teamId } from "./admin-fixture";

const { t } = locale;
const platform = { ...admin, agency: null, role_code: "PLATFORM_ADMIN", permissions: ["rule.manage"] };
const row = { id: teamId, name: "تحذير", code: "ROAD_FIRE", description: "نار", is_active: true,
  primary_hazard_type: "FIRE", secondary_kind: "ROAD", secondary_types: ["ANY"], max_distance_m: 0,
  danger_buffer_m: 30, resulting_severity: 4, closes_roads: true, warning_template: "notifications.sos.title" };
test("rule management requires both role and permission", () => {
  for (const user of [{ ...admin, permissions: ["rule.manage"] }, { ...platform, permissions: ["user.manage"] }]) {
    const { view } = setup(() => page([]), user);
    expect(view.queryByText(t("hazardRules"))).toBeNull();
    view.unmount();
  }
});
test("reject incompatible or repeated operands and unsupported templates before changing active status", async () => {
  let saved = row;
  const { view, click, writes, person } = setup(req => {
    if (req.method === "GET") return page([saved]);
    saved = { ...row, is_active: false };
    return Response.json(saved);
  }, platform);
  await click(t("hazardRules"));
  await click(row.name);
  await view.findByText(row.warning_template);
  await click(t("ruleEdit"));
  const types = view.getByLabelText(t("ruleTypes"));
  for (const wrong of ["TRANSFORMER", "ANY،ANY"]) {
    await person.clear(types);
    await person.type(types, wrong);
    await click(t("continueAction"));
    await view.findByText(t("ruleMismatch"));
  }
  await person.clear(types);
  await person.type(types, "ANY");
  const warning = view.getByLabelText(t("ruleWarning"));
  await person.clear(warning);
  await person.type(warning, "{{other}");
  await click(t("continueAction"));
  expect(warning.getAttribute("aria-invalid")).toBe("true");
  expect(writes).toHaveLength(0);
  await person.clear(warning);
  await person.type(warning, row.warning_template);
  const enabled = view.getByRole("switch", { name: t("ruleEnabled"), checked: true });
  await person.click(enabled);
  expect(enabled).toHaveProperty("checked", false);
  await click(t("continueAction"));
  await view.findByText(new RegExp(t("inactive")));
  expect(writes[0]?.method).toBe("PATCH");
  expect(await writes[0]?.json()).toEqual({ is_active: false });
});
test("server denial hides rule management", async () => {
  const { view, click } = setup(() => problem("permission_denied", 403), platform);
  await click(t("hazardRules"));
  await view.findByText(t("errors.permission_denied"));
  expect(view.queryByText(t("ruleAdd"))).toBeNull();
});
test("create a road rule with Arabic distances and authorized street substitution", async () => {
  let created = false;
  const { view, click, person, writes } = setup(req => {
    if (req.method === "GET") return page(created ? [row] : []);
    created = true;
    return Response.json(row, { status: 201 });
  }, platform);
  await click(t("hazardRules"));
  await click(t("ruleAdd"));
  const enter = async (key: Parameters<typeof t>[0], v: string) => person.type(view.getByLabelText(t(key)), v);
  await enter("name", row.name);
  await enter("ruleDescription", row.description);
  await enter("ruleCode", row.code);
  await enter("ruleTypes", "ANY");
  await enter("ruleWarning", "{{street}");
  await enter("ruleDistance", "٠");
  await enter("ruleBuffer", "٣٠");
  await person.selectOptions(view.getByLabelText(t("ruleSecond")), "ROAD");
  await person.selectOptions(view.getByLabelText(t("hazardKind")), "FIRE");
  await person.selectOptions(view.getByLabelText(t("severity")), "4");
  await person.selectOptions(view.getByLabelText(t("ruleCloses")), "yes");
  await click(t("continueAction"));
  await view.findByText(row.name);
  expect(writes[0]?.method).toBe("POST");
  expect(await writes[0]?.json()).toMatchObject({ secondary_types: ["ANY"], warning_template: "{street}", danger_buffer_m: 30 });
});
