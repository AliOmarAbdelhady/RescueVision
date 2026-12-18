// @vitest-environment jsdom
import { expect, test } from "vitest";
import { admin, locale, page, problem, setup, teamId } from "./admin-fixture";

const { t } = locale;
const platform = { ...admin, agency: null, role_code: "PLATFORM_ADMIN", permissions: ["model.manage"] };
const digest = "a".repeat(64);
const row = { id: teamId, name: "Survey", version: "v1", task: "BUILDING_SEGMENTATION", architecture: "U-Net",
  revision: "c".repeat(64), training_datasets: ["Dataset"], weights_sha256: digest, metrics: { iou: 0.5 }, is_active: false, created_at: "2026-12-14T09:21:07Z" };
const label = row.name + " · " + row.version;
test("a model permission alone cannot access platform administration", () => {
  const { view } = setup(() => page([]), { ...admin, permissions: ["model.manage"] });
  expect(view.queryByText(t("aiModels"))).toBeNull();
});
test.each(["active", "stale", "denied"])("require reviewed version, digest and fresh metrics before activation (%s)", async scenario => {
  let checks = 0;
  let activated = false;
  const { click, view, person, writes } = setup(req => {
    if (req.method === "POST") {
      activated = true;
      return Response.json({ ...row, is_active: true });
    }
    checks++;
    if (checks > 1 && scenario === "denied") return problem("permission_denied", 403);
    return page([{ ...row, is_active: activated, weights_sha256: checks > 1 && scenario === "stale" ? "b".repeat(64) : digest }]);
  }, platform);
  await click(t("aiModels"));
  await click(label);
  const metric = await view.findByText("iou");
  expect(metric.closest("dt")?.nextElementSibling?.textContent).toBe("0.5");
  await click(t("modelActivate"));
  await person.type(view.getByLabelText(t("modelVersion")), row.version);
  await person.selectOptions(view.getByLabelText(t("modelConfirm")), "yes");
  await person.type(view.getByLabelText(t("modelRepeat")), "bad");
  await click(t("continueAction"));
  expect(writes).toHaveLength(0);
  await person.clear(view.getByLabelText(t("modelRepeat")));
  await person.type(view.getByLabelText(t("modelRepeat")), digest);
  await click(t("continueAction"));
  if (scenario === "active") {
    await view.findByText(t("ACTIVE"));
    expect(writes[0]?.headers.get("X-Model-Revision")).toBe(row.revision);
    expect(writes.map(r => new URL(r.url).pathname)).toEqual(["/api/v1/admin/ai-models/" + teamId + "/activate"]);
    expect(view.queryByText(t("modelEdit"))).toBeNull();
  } else {
    await view.findByText(t(scenario === "denied" ? "errors.permission_denied" : "modelChanged"));
    expect(writes).toHaveLength(0);
  }
});
test("incomplete evidence blocks activation and paired weights are required when editing", async () => {
  const { view, click, person, writes } = setup(req => req.method === "GET" ? page([{ ...row, metrics: null }]) : Response.json(row), platform);
  await click(t("aiModels"));
  await click(label);
  expect(view.queryByText(t("modelActivate"))).toBeNull();
  await click(t("modelEdit"));
  await person.type(view.getByLabelText(t("modelWeights")), "models/test.onnx");
  await click(t("continueAction"));
  expect(writes).toHaveLength(0);
  await person.type(view.getByLabelText(t("modelDigest")), digest);
  await person.type(view.getByLabelText(t("modelMetrics")), '{{"iou":0.5}');
  await click(t("continueAction"));
  await view.findByText(t("done"));
  expect(await writes[0]?.json()).toEqual({ weights_uri: "models/test.onnx", weights_sha256: digest, metrics: { iou: 0.5 } });
});
test("registration creates an inactive model without evidence or activation", async () => {
  const { view, click, person, writes } = setup(req => req.method === "GET" ? page([]) :
    Response.json({ ...row, metrics: null, weights_sha256: null }, { status: 201 }), platform);
  await click(t("aiModels"));
  await click(t("modelRegister"));
  await person.type(view.getByLabelText(t("name")), row.name);
  await person.type(view.getByLabelText(t("modelVersion")), row.version);
  await person.type(view.getByLabelText(t("modelArchitecture")), row.architecture);
  await person.selectOptions(view.getByLabelText(t("modelTask")), row.task);
  await click(t("continueAction"));
  await view.findByText(t("done"));
  expect(writes).toHaveLength(1);
  expect(await writes[0]?.json()).toEqual({ name: row.name, architecture: row.architecture, version: row.version, task: row.task });
});
