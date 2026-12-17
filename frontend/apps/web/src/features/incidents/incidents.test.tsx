// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import IncidentDetail from "./incident-detail";
import { IncidentList } from "./incidents";
import { incidentSearch } from "./search";

const id = "01939a00-0000-7000-8000-000000000002";
const item = {
  id, name: "Visible", code: "INC", disaster_type: "FLOOD", status: "ACTIVE", severity: 2,
  lead_agency_id: id, started_at: "2026-12-14T09:21:07Z", closed_at: null,
  is_historical: false, participation_status: "ACTIVE",
};
const viewer: Profile = {
  id, email: "viewer@example.org", full_name: "Viewer", phone: null, role_code: "ANALYST", agency: null, mfa_enabled: false, permissions: [],
};
function setup(send: (request: Request) => Promise<Response>) {
  const cache = new QueryClient();
  const props = {
    client: gateway({ baseUrl: "https://console.example", send }), user: viewer,
    locale: language("ar"), scope: { actor: "staff", channel: "web" as const },
    selection: incidentSearch({}), select: vi.fn(),
  };
  return { cache, props };
}
afterEach(cleanup);

test("only validated selections and filters reach the query", () => {
  expect(incidentSearch({ incident: id, status: "ACTIVE", token: "unknown" })).toEqual({ incident: id, status: "ACTIVE" });
  expect(incidentSearch({ incident: "broken", status: "unknown" })).toEqual({});
});

test("changing filters starts at page one and makes no per-row requests", async () => {
  const user = userEvent.setup();
  const send = vi.fn((request: Request) => {
    const params = new URL(request.url).searchParams;
    expect(params.has("cursor")).toBe(false);
    return Promise.resolve(Response.json(params.has("status")
      ? { items: [], next_cursor: null } : { items: [item], next_cursor: "page.next" }));
  });
  const { cache, props } = setup(send);
  const view = render(<QueryClientProvider client={cache}><IncidentList {...props} /></QueryClientProvider>);
  expect(view.getByRole("status")).toBeTruthy();
  await user.click(await view.findByText("Visible"));
  expect(props.select).toHaveBeenCalledWith({ incident: id });
  await user.click(view.getByRole("button", { name: "مغلق" }));
  expect(props.select).toHaveBeenLastCalledWith({ status: "CLOSED" });
  view.rerender(<QueryClientProvider client={cache}><IncidentList {...props} selection={{ status: "CLOSED" }} /></QueryClientProvider>);
  expect(await view.findByText("لا توجد حوادث تطابق هذه المرشحات.")).toBeTruthy();
  expect(send).toHaveBeenCalledTimes(2);
});

test("a hidden incident replaces previously visible detail after refresh", async () => {
  const user = userEvent.setup();
  const send = vi.fn<(request: Request) => Promise<Response>>().mockResolvedValueOnce(Response.json({ ...item, agencies: [], next_cursor: null }))
    .mockResolvedValueOnce(Response.json({
      code: "incident_not_found", message_key: "errors.incident_not_found", status: 404,
    }, { status: 404, headers: { "content-type": "application/problem+json" } }));
  const { cache, props } = setup((request: Request) => request.url.endsWith("/events")
    ? Promise.resolve(new Response(null, { status: 503 })) : send(request));
  const view = render(<QueryClientProvider client={cache}><IncidentDetail {...props} id={id} /></QueryClientProvider>);
  expect(await view.findByText("Visible")).toBeTruthy();
  await user.click(view.getByRole("button", { name: "تحديث" }));
  expect(await view.findByRole("alert")).toBeTruthy();
  expect(view.queryByText("Visible")).toBeNull();
});

test("incident links keep only valid scoped mission and road state", () => {
  const mission = "01939a00-0000-7000-8000-000000000003";
  expect(incidentSearch({ incident: id, mission, closed: true, segment: 91, bbox: "0,1,2,3", note: "private" }))
    .toEqual({ incident: id, mission, closed: true, segment: 91 });
  expect(incidentSearch({ mission, segment: 91, status: "ACTIVE", closed: true })).toEqual({ status: "ACTIVE" });
  expect(incidentSearch({ incident: "invalid", mission, segment: 91, closed: true })).toEqual({});
  for (const segment of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, "01", "+1", "2x", [1], true]) {
    expect(incidentSearch({ incident: id, segment, mission: "invalid", closed: "yes" })).toEqual({ incident: id });
  }
});
