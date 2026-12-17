// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import { PositionPanel } from "./positions";

const locale = language("ar");
const { t } = locale;
const incident = "01939a00-0000-7000-8000-0000000000f1";
const actor = "01939a00-0000-7000-8000-0000000000a1";
const viewer: Profile = { id: actor, email: "viewer@example.org", full_name: "Viewer", phone: null,
  role_code: "COMMANDER", agency: null, mfa_enabled: false, permissions: ["incident.view"] };
const fix = { user_id: actor, mission_id: null, recorded_at: new Date(Date.now() - 400000).toISOString(),
  geom: { lat: 30.001, lon: 31.001 }, accuracy_m: 10 };
const latest = { ...fix, age_seconds: 400, is_stale: true };
const page = (items: unknown[]) => Response.json({ items, next_cursor: null });
const denied = () => Response.json({ code: "permission_denied", status: 403, message_key: "errors.permission_denied" },
  { status: 403, headers: { "content-type": "application/problem+json" } });

function setup(reply: (url: URL) => Response, user = viewer, copy = locale) {
  const { t } = copy;
  const hits: URL[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const url = new URL(request.url);
    hits.push(url);
    return Promise.resolve(reply(url));
  } });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <PositionPanel user={user} scope={{ channel: "web", actor }} client={client} incident={incident} locale={copy} />
  </QueryClientProvider>);
  const actions = userEvent.setup();
  async function search(east = "٣١.٠١") {
    await actions.click(view.getByText(t("positionArea")));
    for (const [name, value] of [["west", "٣١"], ["south", "٣٠"], ["east", east], ["north", "٣٠.٠١"]] as const) {
      await actions.type(view.getByLabelText(t(name)), value);
    }
    await actions.click(view.getByText(t("continueAction")));
  }
  return { view, actions, hits, search };
}
afterEach(cleanup);

test("an Arabic box loads a bounded page and an explicit history selection uses one hour without bbox", async () => {
  const { view, actions, hits, search } = setup(url => page([url.pathname.endsWith("/latest") ? latest : { ...fix, id: 23 }]));
  expect(hits).toHaveLength(0);
  await search();
  await view.findByText(t("positionOld"));
  expect(hits[0]?.searchParams.get("bbox")).toBe("31,30,31.01,30.01");
  expect(hits[0]?.searchParams.get("limit")).toBe("25");
  expect(hits).toHaveLength(1);
  await actions.click(view.getByText(t("positionHistory")));
  const history = within(await view.findByRole("region", { name: t("positionHistory") }));
  await history.findByRole("list");
  const params = hits[1]?.searchParams;
  expect(params?.get("user_id")).toBe(actor);
  expect(params?.has("bbox")).toBe(false);
  expect(Date.parse(params?.get("to") ?? "") - Date.parse(params?.get("from") ?? "")).toBe(3600000);
  expect(hits).toHaveLength(2);
});

test("a denied refresh removes visible positions and history", async () => {
  let revoked = false;
  const { view, search, actions } = setup(() => revoked ? denied() : page([latest]));
  await search();
  await view.findByText(actor);
  revoked = true;
  await actions.click(view.getByText(t("refresh")));
  await view.findByText(t("errors.permission_denied"));
  expect(view.queryByText(actor)).toBeNull();
  expect(view.queryByText(t("positionHistory"))).toBeNull();
});

test("permission loss and oversized areas make no requests", async () => {
  const missing = setup(denied, { ...viewer, permissions: [] });
  expect(missing.view.queryByText(t("positionArea"))).toBeNull();
  expect(missing.hits).toHaveLength(0);
  cleanup();
  const invalid = setup(denied);
  await invalid.search("٣٢");
  await invalid.view.findByText(t("positionBounds"));
  expect(invalid.hits).toHaveLength(0);
});

test("an empty area shows no records", async () => {
  const { view, search } = setup(() => page([]));
  await search();
  expect(await view.findByText(t("noRecords"))).toBeTruthy();
});

test("a successful page outside the selected bounds is rejected", async () => {
  const { view, search } = setup(() => page([{ ...latest, geom: { lat: 32, lon: 31 } }]));
  await search();
  await view.findByText(t("errors.unknown"));
  expect(view.queryByText(actor)).toBeNull();
});

test.each(["en", "ar"])("paging cannot make a stale responder position fresh again (%s)", async code => {
  const copy = language(code);
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  try {
    const first = { ...fix, recorded_at: new Date(Date.now() - 295000).toISOString(), age_seconds: 295, is_stale: false };
    const { view, search, actions } = setup(url => url.searchParams.has("cursor")
      ? page([{ ...first, age_seconds: 1, user_id: incident, recorded_at: new Date(Date.now() - 1000).toISOString() }])
      : Response.json({ items: [first], next_cursor: "next.page" }), viewer, copy);
    await search();
    await view.findByText(actor);
    expect(view.queryByText(copy.t("positionOld"))).toBeNull();
    act(() => { vi.advanceTimersByTime(10000); });
    expect(view.getByText(copy.t("positionOld"))).toBeTruthy();
    await actions.click(view.getByText(copy.t("more")));
    await view.findByText(incident);
    expect(view.getAllByText(copy.t("positionOld"))).toHaveLength(1);
  } finally {
    cleanup();
    vi.useRealTimers();
  }
});
