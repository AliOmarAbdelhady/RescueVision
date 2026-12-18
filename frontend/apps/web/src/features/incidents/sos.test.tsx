// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import type { Detail } from "./manage";
import { SosPanel } from "./sos";

const agency = "01939a00-0000-7000-8000-00000000000a";
const id = "01939a00-0000-7000-8000-0000000000f1";
const sosId = "01939a00-0000-7000-8000-0000000000c1";
const locale = language("ar");
const { t } = locale;
const dispatcher: Profile = {
  id: "01939a00-0000-7000-8000-000000000001", email: "c@example.org", full_name: "Commander", phone: null,
  role_code: "COMMANDER", agency: { id: agency, name: "Lead" }, mfa_enabled: false, permissions: ["sos.respond", "incident.view"],
};
const item = { id, name: "فيضان", severity: 3, status: "ACTIVE" as const, lead_agency_id: agency, is_historical: false, capabilities: { operations: true, manage_roster: false, upload: false, analyze: false }, access_expires_at: null,
  participation_status: "ACTIVE" as const };
const raised = { id: sosId, user_id: "01939a00-0000-7000-8000-000000000004", location: { lat: 30.05, lon: 31.25 },
  media_id: null, location_error_m: 12, message: "محاصرون في الطابق الثاني", status: "TRIGGERED", triggered_at: "2026-12-15T09:00:00Z",
  acknowledged_at: null, acknowledged_by: null, resolved_at: null, resolution_note: null };
const scope = { channel: "web" as const, actor: dispatcher.id, agency };
const problem = (code: string, status: number) => Response.json({ status, code, message_key: "errors." + code },
  { status, headers: { "content-type": "application/problem+json" } });

function setup(user: Profile, write: (request: Request) => Response, rows: unknown[] = [raised], shown: Detail = item) {
  const writes: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    if (request.method === "GET") return Promise.resolve(Response.json({ items: rows, next_cursor: null }));
    writes.push(request);
    return Promise.resolve(write(request));
  } });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <SosPanel client={client} scope={scope} user={user} locale={locale} item={shown} />
  </QueryClientProvider>);
  return { view, writes };
}
afterEach(cleanup);

test("an SOS shows its message, place and that no responder has it yet; readers get no commands", async () => {
  const { view } = setup({ ...dispatcher, permissions: ["incident.view"] }, () => Response.json({}));
  expect(await view.findByText(t("TRIGGERED"))).toBeTruthy();
  expect(view.getByText("محاصرون في الطابق الثاني")).toBeTruthy();
  const place = t("sosPlace").replace("{lat}", (30.05).toLocaleString("ar")).replace("{lon}", (31.25).toLocaleString("ar"))
    .replace("{error}", (12).toLocaleString("ar"));
  expect(view.getByText(place)).toBeTruthy();
  expect(view.queryByRole("button", { name: t("acknowledgeSos") })).toBeNull();
  expect(view.queryByRole("button", { name: t("resolveSos") })).toBeNull();
});

test("acknowledging asks first and sends no body or key", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(dispatcher, () => Response.json({ sos_id: sosId, status: "ACKNOWLEDGED" }));
  await user.click(await view.findByRole("button", { name: t("acknowledgeSos") }));
  expect(writes).toHaveLength(0);
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("done"))).toBeTruthy();
  expect(new URL(writes[0]?.url ?? "").pathname).toBe(`/api/v1/incidents/${id}/sos/${sosId}/acknowledge`);
  expect(writes[0]?.headers.get("Idempotency-Key")).toBeNull();
});

test("resolving sends the trimmed note, and an empty note is sent as null", async () => {
  const user = userEvent.setup();
  const { view, writes } = setup(dispatcher, () => Response.json({ sos_id: sosId, status: "RESOLVED" }));
  await user.click(await view.findByRole("button", { name: t("resolveSos") }));
  await user.type(view.getByRole("textbox", { name: t("resolutionNote") }), "  تم الإخلاء  ");
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("done"))).toBeTruthy();
  expect(await writes[0]?.json()).toEqual({ note: "تم الإخلاء" });
  cleanup();
  const empty = setup(dispatcher, () => Response.json({ sos_id: sosId, status: "RESOLVED" }));
  await user.click(await empty.view.findByRole("button", { name: t("resolveSos") }));
  await user.click(empty.view.getByRole("button", { name: t("continueAction") }));
  expect(await empty.view.findByText(t("done"))).toBeTruthy();
  expect(await empty.writes[0]?.json()).toEqual({ note: null });
});

test("an SOS another responder already moved shows the catalogued refusal", async () => {
  const user = userEvent.setup();
  const { view } = setup(dispatcher, () => problem("sos_transition", 409));
  await user.click(await view.findByRole("button", { name: t("acknowledgeSos") }));
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByText(t("errors.sos_transition"))).toBeTruthy();
});

test("resolved alerts and closed incidents offer no commands, and a denied list shows the refusal", async () => {
  const resolved = { ...raised, status: "RESOLVED", acknowledged_at: "2026-12-15T09:05:00Z", acknowledged_by: dispatcher.id,
    resolved_at: "2026-12-15T09:30:00Z", resolution_note: "تم الإخلاء" };
  const done = setup(dispatcher, () => Response.json({}), [resolved]);
  expect(await done.view.findByText(t("RESOLVED"))).toBeTruthy();
  expect(done.view.getByText("تم الإخلاء")).toBeTruthy();
  expect(done.view.queryByRole("button", { name: t("resolveSos") })).toBeNull();
  cleanup();
  const closed = setup(dispatcher, () => Response.json({}), [raised], { ...item, status: "CLOSED" });
  expect(await closed.view.findByText(t("TRIGGERED"))).toBeTruthy();
  expect(closed.view.queryByRole("button", { name: t("acknowledgeSos") })).toBeNull();
  cleanup();
  const client = gateway({ baseUrl: "https://console.example", send: () => Promise.resolve(problem("permission_denied", 403)) });
  const denied = render(<QueryClientProvider client={new QueryClient()}>
    <SosPanel client={client} scope={scope} user={dispatcher} locale={locale} item={item} />
  </QueryClientProvider>);
  expect(await denied.findByText(t("errors.permission_denied"))).toBeTruthy();
  expect(denied.queryByText(t("TRIGGERED"))).toBeNull();
});

test("withdrawal removes both commands even with the response grant", async () => {
  const { view, writes } = setup(dispatcher, () => Response.json({}), [raised], { ...item, participation_status: "WITHDRAWN" });
  await view.findByText(raised.message);
  expect(view.queryByRole("button", { name: t("acknowledgeSos") })).toBeNull();
  expect(view.queryByRole("button", { name: t("resolveSos") })).toBeNull();
  expect(writes).toHaveLength(0);
});

test("a cached alert stays hidden on reopen while access is checked and after denial", async () => {
  const cache = new QueryClient();
  let deny!: (value: Response) => void;
  const pending = new Promise<Response>(resolve => { deny = resolve; });
  let first = true;
  const client = gateway({ baseUrl: "https://console.example", send: () => first
    ? Promise.resolve(Response.json({ items: [raised], next_cursor: null })) : pending });
  const open = () => render(<QueryClientProvider client={cache}>
    <SosPanel client={client} scope={scope} user={dispatcher} locale={locale} item={item} />
  </QueryClientProvider>);
  const initial = open();
  await initial.findByText(raised.message);
  initial.unmount();
  first = false;
  const view = open();
  expect(view.queryByText(raised.message)).toBeNull();
  expect(view.queryByRole("button", { name: t("acknowledgeSos") })).toBeNull();
  deny(problem("permission_denied", 403));
  await view.findByText(t("errors.permission_denied"));
  expect(view.queryByText(raised.message)).toBeNull();
  view.unmount();
  cache.clear();
});

test("a failed refresh suspends response commands until a successful retry", async () => {
  const user = userEvent.setup();
  let available = true;
  let now = 0;
  const client = gateway({ baseUrl: "https://console.example", now: () => now, send: () => Promise.resolve(available
    ? Response.json({ items: [raised], next_cursor: null }) : problem("service_unavailable", 503)) });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <SosPanel client={client} scope={scope} user={dispatcher} locale={locale} item={item} />
  </QueryClientProvider>);
  await view.findByRole("button", { name: t("acknowledgeSos") });
  available = false;
  await user.click(view.getByRole("button", { name: t("refresh") }));
  await view.findByText(t("stale"));
  expect(view.queryByRole("button", { name: t("acknowledgeSos") })).toBeNull();
  expect(view.queryByRole("button", { name: t("resolveSos") })).toBeNull();
  available = true;
  now += 6000; // The read lane pauses for five seconds plus jitter after 503.
  await user.click(view.getByRole("button", { name: t("retry") }));
  await view.findByRole("button", { name: t("acknowledgeSos") });
});
