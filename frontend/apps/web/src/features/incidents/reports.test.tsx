// @vitest-environment jsdom
import { admin } from "../admin/admin-fixture";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import ReportPanel from "./reports";

const incident = "01939a00-0000-7000-8000-0000000000f1";
const id = "01939a00-0000-7000-8000-0000000000a1";
const summary = { id, incident_id: incident, title: "Frozen report", report_type: "FULL_INCIDENT", status: "DRAFT",
  pdf_ready: false, created_at: "2026-12-15T09:00:00Z" };
const stats = { locale: "en", mission_id: null, mission_status: null, buildings: 5, coverage_gaps: 2, confirmed: 3, pending: 1,
  grades: { UNCLASSIFIED: 2, MINOR: 3 }, costs: [{ currency: "EGP", low: 123, high: 456 }], models: [{ name: "Survey", version: "v2" }], cases: 4 };
const report = { ...summary, stats_snapshot: stats, disclaimer: "Frozen disclaimer", commentary: "Frozen commentary",
  period_from: null, period_to: null, scope_zone_id: null, approved_at: null, shares: [], review_note: null };
const cache = new QueryClient();
afterEach(() => { cleanup(); cache.clear(); });
function setup(reply?: (req: Request) => Response | undefined, shared = false, locale = language("ar"), actor?: typeof admin) {
  const seen: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: req => {
    seen.push(req);
    return Promise.resolve(reply?.(req) ?? (req.url.endsWith(id) ? Response.json(report) : Response.json({ items: [summary], next_cursor: null })));
  } });
  const view = render(<QueryClientProvider client={cache}>
    <ReportPanel actor={actor} client={client} locale={locale} incident={shared ? undefined : incident} scope={{ actor: id, channel: "web" }} />
  </QueryClientProvider>);
  const person = userEvent.setup();
  return { view, person, seen, t: locale.t, click: async (name: string) => person.click(await view.findByRole("button", { name })) };
}
test.each(["ar", "en"] as const)("review frozen data without live lookups %s", async code => {
  const { click, view, seen, t } = setup(undefined, false, language(code));
  await click(summary.title);
  await view.findByText(report.commentary);
  expect(view.getByText("123 – 456 EGP")).toBeTruthy();
  expect(view.getByText("Survey · v2")).toBeTruthy();
  expect(view.getByText(new RegExp(t("reportGaps")))).toBeTruthy();
  expect(seen).toHaveLength(2);
});
test.each(["denied", "scope", "counts", "range"])("fail closed for %s", async mode => {
  const { click, view } = setup(req => !req.url.endsWith(id) ? undefined : mode === "denied" ? new Response(null, { status: 403 }) :
    Response.json({ ...report, incident_id: mode === "scope" ? id : incident, stats_snapshot: { ...stats,
      buildings: mode === "counts" ? 9 : 5, costs: mode === "range" ? [{ low: 50, high: 2, currency: "EGP" }] : [] } }));
  await click(summary.title);
  await view.findByRole("alert");
  expect(view.queryByText(report.commentary)).toBeNull();
});
test("a shared reference opens just the requested report", async () => {
  const { click, view, seen, t, person } = setup(undefined, true);
  await click(t("reports"));
  await person.type(view.getByLabelText(t("reportIncident")), incident);
  await person.type(view.getByLabelText(t("reportId")), id);
  await click(t("continueAction"));
  await view.findByText(report.disclaimer);
  expect(seen.map(req => new URL(req.url).pathname)).toEqual(["/api/v1/incidents/" + incident + "/reports/" + id]);
});

const commander = { ...admin, role_code: "COMMANDER", permissions: ["report.generate", "report.approve"] };
test.each(["ar", "en"] as const)("OD-03 prevents analyst edits in %s", async code => {
  const { click, view, t, seen } = setup(undefined, false, language(code), { ...admin, role_code: "ANALYST", permissions: ["report.generate"] });
  await click(summary.title);
  await view.findByText(t("errors.report_draft_owner_required"));
  expect(view.queryByText(t("reportSubmit"))).toBeNull();
  expect(seen.every(r => r.method === "GET")).toBe(true);
});
test("mission report requires a mission before creating a single draft", async () => {
  const { click, view, t, seen, person } = setup(req => req.method === "POST" ?
    Response.json({ ...report, report_type: "MISSION_AFTER_ACTION", stats_snapshot: { ...stats, mission_id: id, mission_status: "COMPLETED" } }) :
    undefined, false, language("ar"), commander);
  await click(t("reportNew"));
  await person.type(view.getByLabelText(t("reportTitle")), "Draft");
  await person.selectOptions(view.getByLabelText(t("reportType")), "MISSION_AFTER_ACTION");
  await click(t("continueAction"));
  expect(seen.every(r => r.method === "GET")).toBe(true);
  await person.type(view.getByLabelText(t("reportMission")), id);
  await click(t("continueAction"));
  expect(await seen.find(r => r.method === "POST")?.json()).toMatchObject({ mission_id: id, locale: "ar", report_type: "MISSION_AFTER_ACTION" });
});
test.each(["edit", "submit", "return", "approve", "stale", "denied"] as const)("manual report decision: %s", async mode => {
  let reads = 0;
  const pending = mode === "return" || mode === "approve";
  let current = { ...report, status: pending ? "PENDING_APPROVAL" : "DRAFT" };
  const { click, view, t, seen, person } = setup(req => {
    if (req.method === "GET") return req.url.endsWith(id) ?
      Response.json(++reads > 1 && mode === "stale" ? { ...current, commentary: "Changed" } : current) : undefined;
    if (mode === "denied") return Response.json({ code: "not_authoring_agency", message_key: "errors.not_authoring_agency", status: 403 },
      { status: 403, headers: { "content-type": "application/problem+json" } });
    current = { ...current, status: mode === "approve" ? "APPROVED" : mode === "submit" ? "PENDING_APPROVAL" : "DRAFT" };
    return Response.json(current);
  }, false, language("en"), commander);
  await click(summary.title);
  await click(t(mode === "edit" ? "reportEdit" : mode === "approve" ? "reportApprove" : mode === "return" ? "reportReturn" : "reportSubmit"));
  if (mode === "return") {
    await click(t("continueAction"));
    expect(seen.every(r => r.method === "GET")).toBe(true);
    await person.type(view.getByLabelText(t("reportReviewNote")), "Recheck evidence");
  }
  await click(t("continueAction"));
  if (mode === "stale" || mode === "denied") {
    const alert = await view.findByRole("alert");
    expect(alert.textContent).toContain(t(mode === "stale" ? "errors.report_transition_invalid" : "errors.not_authoring_agency"));
  }
  const writes = seen.filter(req => req.method !== "GET");
  expect(writes).toHaveLength(mode === "stale" ? 0 : 1);
  if (mode === "edit") expect(writes[0]?.method).toBe("PATCH");
  else if (mode !== "stale") expect(writes[0]?.url.endsWith("/" + (mode === "denied" ? "submit" : mode))).toBe(true);
});
test("withdrawn read access at preflight removes the snapshot before submission", async () => {
  let reads = 0;
  const { click, t, view, seen } = setup(req => req.url.endsWith(id) && ++reads > 1 ?
    new Response(null, { status: 403 }) : undefined, false, language("en"), commander);
  await click(summary.title);
  await click(t("reportSubmit"));
  await click(t("continueAction"));
  await view.findByRole("alert");
  expect(view.queryByText(report.commentary)).toBeNull();
  expect(seen.every(req => req.method === "GET")).toBe(true);
});

test("publication requires its own action and never shares automatically", async () => {
  let status = "APPROVED";
  const { click, t, view, seen } = setup(req => {
    if (req.method === "POST") status = "PUBLISHED";
    return req.url.endsWith(id) || req.method === "POST" ? Response.json({ ...report, status }) : undefined;
  }, false, language("en"), { ...commander, permissions: ["report.approve", "report.share"] });
  await click(summary.title);
  await click(t("reportPublish"));
  expect(view.queryByText(t("reportChoose"))).toBeNull();
  await click(t("continueAction"));
  await view.findByText(t("reportChoose"));
  expect(seen.filter(r => r.method === "POST").map(r => r.url.split("/").at(-1))).toEqual(["publish"]);
});
const agencies = Array.from({ length: 23 }, (_, i) => ({
  id: "01939a00-0000-7000-8000-" + String(i + 1).padStart(12, "0"), name: "Agency " + String(i),
  agency_type: "EMS", phone: null, is_active: i !== 22, created_at: summary.created_at, parent_agency_id: null,
}));
test("confirm only the selected active agencies, cap at twenty and exclude existing recipients", async () => {
  const current = { ...report, status: "PUBLISHED", shares: [agencies[21]?.id] };
  const { click, t, view, seen, person } = setup(req => {
    if (req.url.includes("/agencies")) return Response.json({ items: agencies, next_cursor: null });
    if (req.method === "POST") return Response.json({ ...current, shares: agencies.slice(0, 22).map(item => item.id) });
    return req.url.endsWith(id) ? Response.json(current) : undefined;
  }, false, language("ar"), { ...commander, permissions: ["report.share"] });
  await click(summary.title);
  await click(t("reportChoose"));
  const labels = agencies.map(a => a.name + " · " + a.id);
  await view.findByText(labels[0] ?? "");
  for (const label of labels.slice(0, 20)) await person.click(view.getByText(label));
  expect(view.getByText(labels[20] ?? "").hasAttribute("disabled")).toBe(true);
  for (const label of labels.slice(21)) expect(view.queryByText(label)).toBeNull();
  await click(t("reportShare"));
  expect(seen.every(req => req.method === "GET")).toBe(true);
  await click(t("continueAction"));
  expect(await seen.find(req => req.method === "POST")?.json()).toEqual({ agency_ids: agencies.slice(0, 20).map(item => item.id) });
});
