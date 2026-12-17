// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import { useState } from "react";
import { row } from "./case-fixture";
import { CasePanel } from "./cases";
import { incidentSearch, type Selection } from "./search";

const incident = "01939a00-0000-7000-8000-0000000000f1";
const id = "01939a00-0000-7000-8000-0000000000a1";
const locale = language("ar");
const { t } = locale;
const viewer: Profile = { id, email: "v@example.org", full_name: "Viewer", phone: null, role_code: "ANALYST",
  agency: null, mfa_enabled: false, permissions: ["incident.view"] };
const page = (items: unknown[], next_cursor: string | null = null) => Response.json({ items, next_cursor });
function setup(reply: (url: URL, request: Request) => Response | Promise<Response>, caseId?: string, user = viewer, cache = new QueryClient(), writable = true, copy = locale) {
  const hits: URL[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const url = new URL(request.url);
    hits.push(url);
    return Promise.resolve(reply(url, request));
  } });
  function Screen() {
    const [selection, select] = useState<Selection>(incidentSearch({ incident, caseId }));
    return <CasePanel writable={writable} client={client} incident={incident} scope={{ channel: "web", actor: id }} user={user}
      connected locale={copy} navigation={{ selection, select }} />;
  }
  const view = render(<QueryClientProvider client={cache}><Screen /></QueryClientProvider>);
  return { view, hits, actions: userEvent.setup() };
}
afterEach(cleanup);

test("open queue shows AI provenance, stale position and danger with explicit detail and timeline reads", async () => {
  const { view, hits, actions } = setup(url => {
    if (url.pathname.endsWith("/events")) return page([{ id: 1, event_type: "NOTE", note: "عند البوابة",
      location: null, created_at: row.created_at, actor_id: id, media_id: null, from_status: null, to_status: null, triage: null }]);
    return url.pathname.endsWith(id) ? Response.json(row) : page([row]);
  });
  expect(hits).toHaveLength(0);
  await actions.click(view.getByText(t("cases")));
  await view.findByText(row.code);
  expect(view.getByText(t("caseDanger"))).toBeTruthy();
  expect(view.getByText(t("caseOld"))).toBeTruthy();
  expect(view.getByText(new RegExp(t("AI_DETECTION"))).textContent).toContain(t("DETECTED"));
  expect(hits).toHaveLength(1);
  expect(hits[0]?.searchParams.get("open_only")).toBe("true");
  await actions.click(view.getByText(row.code));
  await view.findByText(t("caseTimeline"));
  expect(hits).toHaveLength(2);
  await actions.click(view.getByText(t("caseTimeline")));
  await view.findByText("عند البوابة");
  expect(hits).toHaveLength(3);
  expect(hits[2]?.pathname).toContain("/cases/" + id + "/events");
});

test("a scoped deep link does not rely on list membership and rejects another incident", async () => {
  const { view, hits } = setup(() => Response.json({ ...row, incident_id: id }), id);
  await view.findByRole("alert");
  expect(hits).toHaveLength(1);
  expect(hits[0]?.pathname).toContain("/incidents/" + incident + "/cases/" + id);
  expect(view.queryByText(row.code)).toBeNull();
  expect(view.queryByText(t("caseTimeline"))).toBeNull();
  expect(incidentSearch({ caseId: id })).toEqual({});
  expect(incidentSearch({ incident, caseId: "bad" }).caseId).toBeUndefined();
});

test("denied detail refresh hides the timeline and a profile without view permission makes no request", async () => {
  const denied = setup(() => page([]), id, { ...viewer, permissions: [] });
  expect(denied.hits).toHaveLength(0);
  denied.view.unmount();
  let allow = true;
  const { view, actions } = setup(() => allow ? Response.json(row) : new Response(null, { status: 403 }), id);
  await view.findByText(row.code);
  allow = false;
  await actions.click(view.getByText(t("refresh")));
  await view.findByRole("alert");
  expect(view.queryByText(row.code)).toBeNull();
  expect(view.queryByText(t("caseTimeline"))).toBeNull();
});

test("list pagination and all-cases filter use independent cursors", async () => {
  const { view, hits, actions } = setup(url => url.searchParams.has("cursor") || url.searchParams.get("open_only") === "false"
    ? page([]) : page([row], "one.two"));
  await actions.click(view.getByText(t("cases")));
  await actions.click(await view.findByText(t("more")));
  await actions.click(view.getByText(t("caseAll")));
  await view.findByText(t("noRecords"));
  expect(hits.map(url => url.searchParams.get("cursor"))).toEqual([null, "one.two", null]);
});

test("an authored note matching a system string remains literal", async () => {
  const { view, actions } = setup(url => url.pathname.endsWith("/events") ? page([{
    id: 9, event_type: "NOTE", note: "case.details_updated", location: null, created_at: row.created_at,
    actor_id: id, media_id: null, from_status: null, to_status: null, triage: null,
  }]) : Response.json(row), id);
  await actions.click(await view.findByText(t("caseTimeline")));
  expect(await view.findByText("case.details_updated")).toBeTruthy();
});

function deferred() {
  let resolve: (result: Response) => void = () => { throw new Error("Uninitialized response"); };
  const promise = new Promise<Response>(finish => { resolve = finish; });
  return { promise, resolve };
}

test.each([403, 404])("a cached deep link cannot display details while a fresh %s is pending", async status => {
  const cache = new QueryClient();
  const previous = setup(() => Response.json(row), id, viewer, cache);
  await previous.view.findByText(row.code);
  previous.view.unmount();
  const pending = deferred();
  const { view } = setup(() => pending.promise, id, viewer, cache);
  expect(view.queryByText(row.code)).toBeNull();
  expect(view.queryByText(t("caseTimeline"))).toBeNull();
  pending.resolve(new Response(null, { status }));
  await view.findByRole("alert");
  expect(view.queryByText(row.code)).toBeNull();
});

test("reopening a cached timeline requires new authorization before showing notes", async () => {
  const pending = deferred();
  let previous = true;
  const { view, actions } = setup(url => {
    if (!url.pathname.endsWith("/events")) return Response.json(row);
    if (!previous) return pending.promise;
    previous = false;
    return page([{ id: 1, event_type: "NOTE", note: "سري", location: null, created_at: row.created_at,
      actor_id: id, media_id: null, from_status: null, to_status: null, triage: null }]);
  }, id);
  await actions.click(await view.findByText(t("caseTimeline")));
  await view.findByText("سري");
  await actions.click(view.getByText(t("caseTimelineHide")));
  await actions.click(view.getByText(t("caseTimeline")));
  expect(view.queryByText("سري")).toBeNull();
  pending.resolve(new Response(null, { status: 403 }));
  await view.findByRole("alert");
  expect(view.queryByText("سري")).toBeNull();
});

const verifier = { ...viewer, permissions: ["incident.view", "case.verify"] };
const dispatcher = { ...viewer, permissions: [...verifier.permissions, "mission.assign"] };
const mission = { id: incident, incident_id: incident, agency_id: id, code: "MSN-1", title: "بحث",
  mission_type: "SEARCH_RESCUE", priority: 2, status: "ASSIGNED", target_zone_id: null, target_geom: null,
  started_at: null, completed_at: null };

test("human review and assignment each require explicit confirmation and a fresh status", async () => {
  const writes: Request[] = [];
  const { view, actions } = setup((url, request) => {
    if (url.pathname.endsWith("/missions")) return page([
      { ...mission, id, status: "COMPLETED", code: "OLD" }, { ...mission, id, incident_id: id, code: "OTHER" }, mission,
    ]);
    if (request.method === "POST") {
      writes.push(request);
      return Response.json({ case_id: id, event_id: null });
    }
    return Response.json({ ...row, status: ["DETECTED", "VERIFIED", "ASSIGNED"][writes.length] });
  }, id, dispatcher);
  await actions.click(await view.findByText(t("caseVerify")));
  await actions.type(view.getByLabelText(t("caseVerifyNote")), "تمت المراجعة");
  expect(writes).toHaveLength(0);
  await actions.click(view.getByText(t("continueAction")));
  await actions.click(await view.findByText(t("caseAssign")));
  expect(writes[0]?.url).toContain("/cases/" + id + "/verify");
  expect(await writes[0]?.json()).toEqual({ note: "تمت المراجعة" });
  expect(view.getAllByRole("option")).toHaveLength(2);
  await actions.selectOptions(view.getByRole("combobox"), incident);
  expect(writes).toHaveLength(1);
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(new RegExp(t("ASSIGNED")));
  expect(writes[1]?.url).toContain("/cases/" + id + "/assign");
  expect(await writes[1]?.json()).toEqual({ mission_id: incident });
  expect(view.queryByText(t("caseAssign"))).toBeNull();
});

test.each([false, true])("a stale transition or mismatched receipt requires a fresh read (%s)", async mismatch => {
  const { view, actions, hits } = setup((_, request) => request.method === "GET" ? Response.json(row) : mismatch
    ? Response.json({ case_id: incident })
    : Response.json({ status: 409, code: "case_transition_invalid", message_key: "errors.case_transition_invalid" },
      { status: 409, headers: { "content-type": "application/problem+json" } }), id, verifier);
  await actions.click(await view.findByText(t("caseVerify")));
  await actions.click(view.getByText(t("continueAction")));
  const message = await view.findByRole("alert");
  expect(message.textContent).toContain(t(mismatch ? "errors.unknown" : "errors.case_transition_invalid"));
  expect(view.queryByText(t("caseVerify"))).toBeNull();
  expect(hits).toHaveLength(2);
  await actions.click(view.getByText(t("refresh")));
  await view.findByText(t("caseVerify"));
  expect(hits).toHaveLength(3);
});

test("historical, closed and view-only cases offer no decisions and assignment needs both permissions", async () => {
  for (const [user, writable, status, closed] of [[dispatcher, false, "DETECTED", null], [viewer, true, "DETECTED", null],
    [dispatcher, true, "DETECTED", row.created_at], [verifier, true, "VERIFIED", null]] as const) {
    const { view, hits } = setup(() => Response.json({ ...row, status, closed_at: closed }), id, user, new QueryClient(), writable);
    await view.findByText(row.code);
    expect(view.queryByText(t("caseVerify"))).toBeNull();
    expect(view.queryByText(t("caseAssign"))).toBeNull();
    expect(hits).toHaveLength(1);
    view.unmount();
  }
});

test("corrections reject incomplete coordinates and retry the exact changed fields with the same key", async () => {
  const writes: Request[] = [];
  const { view, actions } = setup((_, request) => {
    if (request.method !== "PATCH") return Response.json(row);
    writes.push(request);
    return writes.length === 1 ? new Response(null, { status: 502 }) : Response.json({ case_id: id });
  }, id, verifier);
  await actions.click(await view.findByText(t("caseCorrect")));
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(t("caseUnchanged"));
  await actions.type(view.getByLabelText(t("latitude")), "٣٠.١");
  await actions.click(view.getByText(t("continueAction")));
  expect(writes).toHaveLength(0);
  await actions.type(view.getByLabelText(t("longitude")), "٣١");
  await actions.type(view.getByLabelText(t("hazardAccuracy")), "٥");
  await actions.type(view.getByLabelText(t("casePeople")), "٢");
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(t("errors.unknown"));
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(t("caseCorrect"));
  expect(writes).toHaveLength(2);
  const key = writes[0]?.headers.get("Idempotency-Key");
  expect(key).toBeTruthy();
  expect(writes[1]?.headers.get("Idempotency-Key")).toBe(key);
  for (const request of writes) expect(await request.json()).toEqual({ location: { lat: 30.1, lon: 31 }, location_error_m: 5 });
});

test("a field permission alone cannot correct arbitrary cases in the console", async () => {
  const { view } = setup(() => Response.json(row), id, { ...viewer, permissions: ["incident.view", "case.update"] });
  await view.findByText(row.code);
  expect(view.queryByText(t("caseCorrect"))).toBeNull();
});

test.each(["en", "ar"])("a current case hands its ID to the assigned mission planner only after review (%s)", async code => {
  const copy = language(code);
  const mission = "01939a00-0000-7000-8000-0000000000f3";
  const assigned = { ...row, status: "ASSIGNED", assigned_mission_id: mission };
  const user = { ...viewer, agency: { id, name: "Own" }, permissions: ["incident.view", "route.plan"] };
  const cache = new QueryClient();
  let denied = false;
  const { view, actions, hits } = setup(url => {
    if (url.pathname.endsWith(mission)) return denied ? new Response(null, { status: 403 }) : Response.json({
      id: mission, incident_id: incident, agency_id: id, code: "MSN-1", title: "Search", mission_type: "SEARCH_RESCUE",
      priority: 2, status: "ASSIGNED", target_zone_id: null, target_geom: null, started_at: null, completed_at: null,
      active_route_id: null, linked_cases: 1, next_cursor: null, assignments: [],
    });
    return url.pathname.endsWith(id) ? Response.json(assigned) : page([]);
  }, id, user, cache, true, copy);
  await actions.click(await view.findByText(copy.t("casePlanRoute")));
  await actions.click(await view.findByText(copy.t("planRoute")));
  expect((view.getByLabelText(copy.t("planId")) as HTMLInputElement).value).toBe(id);
  expect((view.getByLabelText(copy.t("planDestination")) as HTMLSelectElement).value).toBe("planCase");
  expect(hits.some(url => url.pathname.endsWith("/plan"))).toBe(false);
  denied = true;
  await cache.invalidateQueries({ queryKey: [{ incident }, "missions"] });
  await view.findByRole("alert");
  expect(view.queryByLabelText(copy.t("planId"))).toBeNull();
});
