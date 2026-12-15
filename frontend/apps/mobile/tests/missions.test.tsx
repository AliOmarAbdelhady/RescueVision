import { cleanup, fireEvent, render } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { language } from "@rescuevision/i18n";
import { gateway, type Profile } from "@rescuevision/api";
import { MyMissions } from "../src/features/missions/mine";

let cache: QueryClient;
beforeEach(() => { cache = new QueryClient(); });
afterEach(async () => {
  try {
    await cleanup();
  } finally {
    cache.clear();
  }
  expect(cache.getQueryCache().getAll()).toHaveLength(0);
});

const me = "01939a00-0000-7000-8000-000000000004";
const incident = "01939a00-0000-7000-8000-0000000000f1";
const missionId = "01939a00-0000-7000-8000-0000000000f3";
const assignmentId = "01939a00-0000-7000-8000-0000000000a1";
const locale = language("ar");
const { t } = locale;
const responder: Profile = { id: me, email: "r@example.org", full_name: "Responder", phone: null, role_code: "FIELD_RESPONDER",
  agency: { id: "01939a00-0000-7000-8000-00000000000a", name: "Own" }, permissions: ["mission.update_status"] };
const mission = { id: missionId, incident_id: incident, agency_id: "01939a00-0000-7000-8000-00000000000a", code: "MSN-1",
  title: "بحث", mission_type: "SEARCH_RESCUE", priority: 2, status: "ASSIGNED", target_zone_id: null, target_geom: null,
  started_at: null, completed_at: null };
const detail = { ...mission, active_route_id: null, linked_cases: 0, next_cursor: null, assignments: [{ id: assignmentId,
  mission_id: missionId, team_id: null, user_id: me, vehicle_id: null, assigned_at: "2026-12-15T09:00:00Z", released_at: null,
  response: "PENDING", responded_at: null }] };
const problem = (code: string, status: number) => Response.json({ status, code, message_key: "errors." + code },
  { status, headers: { "content-type": "application/problem+json" } });

function setup(list: () => Response, write: (count: number) => Response) {
  const writes: Request[] = [];
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    if (request.method !== "GET") {
      writes.push(request);
      return Promise.resolve(write(writes.length));
    }
    return Promise.resolve(new URL(request.url).pathname === "/api/v1/me/missions" ? list() : Response.json(detail));
  } });
  return { writes, client };
}
const page = () => Response.json({ items: [mission], next_cursor: null });

test("a responder accepts a pending assignment after confirming", async () => {
  const { client, writes } = setup(page, () => Response.json({ mission_id: missionId, status: "ASSIGNED", assignment_id: assignmentId, response: "ACCEPTED" }));
  const view = await render(<QueryClientProvider client={cache}><MyMissions client={client} user={responder} locale={locale} /></QueryClientProvider>);
  await fireEvent.press(await view.findByRole("button", { name: "بحث" }));
  await fireEvent.press(await view.findByRole("button", { name: t("acceptAssignment") }));
  expect(writes).toHaveLength(0);
  await fireEvent.press(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("done"))).toBeTruthy();
  expect(await writes[0]?.json()).toEqual({ response: "ACCEPTED", note: null });
  expect(writes[0]?.headers.get("Idempotency-Key")).toBeTruthy();
});

test("a refused decline keeps the note and retries with the same key", async () => {
  const { client, writes } = setup(page, count => count === 1 ? new Response(null, { status: 502 }) : problem("assignment_not_pending", 409));
  const view = await render(<QueryClientProvider client={cache}><MyMissions client={client} user={responder} locale={locale} /></QueryClientProvider>);
  await fireEvent.press(await view.findByRole("button", { name: "بحث" }));
  await fireEvent.press(await view.findByRole("button", { name: t("declineAssignment") }));
  await fireEvent.changeText(view.getByLabelText(t("declineNote")), "الطريق مغلق");
  await fireEvent.press(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("errors.unknown"))).toBeTruthy();
  await fireEvent.press(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("errors.assignment_not_pending"))).toBeTruthy();
  expect(view.getByDisplayValue("الطريق مغلق")).toBeTruthy();
  expect(await writes[1]?.json()).toEqual({ response: "DECLINED", note: "الطريق مغلق" });
  expect(writes[1]?.headers.get("Idempotency-Key")).toBe(writes[0]?.headers.get("Idempotency-Key"));
});

test("a denied list shows the refusal and no missions", async () => {
  const { client } = setup(() => problem("permission_denied", 403), () => Response.json({}));
  const view = await render(<QueryClientProvider client={cache}><MyMissions client={client} user={responder} locale={locale} /></QueryClientProvider>);
  expect(await view.findByText(t("errors.permission_denied"))).toBeTruthy();
  expect(view.queryByRole("button", { name: "بحث" })).toBeNull();
});
