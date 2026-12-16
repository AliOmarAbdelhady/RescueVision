// @vitest-environment jsdom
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
function setup(reply?: (req: Request) => Response | undefined, shared = false, locale = language("ar")) {
  const seen: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: req => {
    seen.push(req);
    return Promise.resolve(reply?.(req) ?? (req.url.endsWith(id) ? Response.json(report) : Response.json({ items: [summary], next_cursor: null })));
  } });
  const view = render(<QueryClientProvider client={cache}>
    <ReportPanel client={client} locale={locale} incident={shared ? undefined : incident} scope={{ actor: id, channel: "web" }} />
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
