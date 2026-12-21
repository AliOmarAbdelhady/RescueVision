// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import { RoadPanel } from "./roads";

const locale = language("ar");
const { t } = locale;
const incident = "01939a00-0000-7000-8000-0000000000f1";
const actor = "01939a00-0000-7000-8000-0000000000a1";
const viewer: Profile = { id: actor, email: "viewer@example.org", full_name: "Viewer", phone: null,
  role_code: "COMMANDER", agency: null, mfa_enabled: false, permissions: ["incident.view"] };
const page = (items: unknown[]) => Response.json({ items, next_cursor: null });
const denied = () => Response.json({ code: "permission_denied", status: 403, message_key: "errors.permission_denied" },
  { status: 403, headers: { "content-type": "application/problem+json" } });

function setup(reply: (url: URL, request: Request) => Response, user = viewer, writable = true, lang = locale) {
  const hits: URL[] = [];
  let clock = Date.now();
  const client = gateway({ now: () => clock, baseUrl: "https://console.example", send: request => {
    const url = new URL(request.url);
    hits.push(url);
    return Promise.resolve(reply(url, request));
  } });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <RoadPanel writable={writable} user={user} scope={{ channel: "web", actor }} client={client} incident={incident} locale={lang} />
  </QueryClientProvider>);
  const actions = userEvent.setup();
  async function search(east = "٣١.٠١") {
    await actions.click(view.getByText(lang.t("roadArea")));
    for (const [name, value] of [["west", "٣١"], ["south", "٣٠"], ["east", east], ["north", "٣٠.٠١"]] as const) {
      await actions.type(view.getByLabelText(lang.t(name)), value);
    }
    await actions.click(view.getByText(lang.t("continueAction")));
  }
  return { view, actions, hits, search, advance: () => { clock += 6000; } };
}
afterEach(cleanup);

const segment = {
  id: 91, name: "شارع النيل", condition: "HAZARD_CLOSED", coordinates: [[31, 30], [31.01, 30.01]],
  cost: -1, reverse_cost: -1, water_depth_cm: 20, length_m: 91, road_class: "SERVICE", distance_m: null,
};
const label = t("roadId").replace("{id}", "91");
test("an Arabic viewport loads one page, then one authorized detail and its observation history", async () => {
  const { view, actions, hits, search } = setup(url => {
    if (url.pathname.endsWith("/91")) return Response.json({ ...segment, closing_alerts: [actor, incident] });
    if (url.pathname.endsWith("/observations")) return page([]);
    return page([segment]);
  });
  expect(hits).toHaveLength(0);
  await search();
  await view.findByText(t("HAZARD_CLOSED"));
  expect(hits).toHaveLength(1);
  expect(hits[0]?.searchParams.get("bbox")).toBe("31,30,31.01,30.01");
  expect(hits[0]?.searchParams.get("limit")).toBe("25");
  await actions.click(view.getByText(label));
  await view.findByText(t("noRecords"));
  expect(view.getByText(actor)).toBeTruthy();
  expect(view.getByText(incident)).toBeTruthy();
  expect(hits).toHaveLength(3);
  await actions.click(view.getByText(t("roadClosed")));
  await view.findByText(label);
  expect(hits[3]?.searchParams.get("closed_only")).toBe("true");
  expect(view.queryByText(actor)).toBeNull();
});

test("unsafe int64 segment identifiers cannot select a rounded neighbor", async () => {
  const { view, search, hits } = setup(() => page([{ ...segment, id: Number.MAX_SAFE_INTEGER + 1 }]));
  await search();
  await view.findByText(t("errors.unknown"));
  expect(view.queryByText(segment.name)).toBeNull();
  expect(hits).toHaveLength(1);
});

test("a mismatched detail cannot trigger history reads", async () => {
  const { view, search, actions, hits } = setup(url => url.pathname.endsWith("/91") ?
    Response.json({ ...segment, id: 92, closing_alerts: [actor] }) : page([segment]));
  await search();
  await actions.click(await view.findByText(label));
  await view.findByText(t("errors.unknown"));
  expect(hits).toHaveLength(2);
  expect(view.queryByText(actor)).toBeNull();
});

test("a denied refresh hides cached roads and loss of permission prevents search", async () => {
  let allowed = true;
  const { view, search, actions } = setup(() => allowed ? page([segment]) : denied());
  await search();
  await view.findByText(label);
  allowed = false;
  await actions.click(view.getByText(t("refresh")));
  await view.findByText(t("errors.permission_denied"));
  expect(view.queryByText(label)).toBeNull();
  view.unmount();
  const hidden = setup(denied, { ...viewer, permissions: [] });
  expect(hidden.view.queryByText(t("roadArea"))).toBeNull();
  expect(hidden.hits).toHaveLength(0);
});

const analyst = { ...viewer, role_code: "ANALYST", permissions: ["incident.view", "hazard.report", "analysis.run", "route.plan"] };
const clear = { ...segment, condition: "CLEAR", water_depth_cm: null, cost: 1, reverse_cost: 1 };
function reportSetup(write: (request: Request) => Response, user = analyst, writable = true, lang = locale) {
  return setup((url, request) => {
    if (request.method === "POST") return write(request);
    if (url.pathname.endsWith("/91")) return Response.json({ ...clear, closing_alerts: [] });
    return url.pathname.endsWith("/observations") ? page([]) : page([clear]);
  }, user, writable, lang);
}

test.each(["ar", "en"])("a responder with hazard.report can submit road observations while a viewer cannot in %s", async tag => {
  const lang = language(tag);
  const writes: Request[] = [];
  const { view, actions, search } = reportSetup(request => {
    writes.push(request);
    return Response.json({ observation_id: 2 }, { status: 201 });
  }, { ...viewer, role_code: "FIELD_RESPONDER", permissions: ["incident.view", "hazard.report"] }, true, lang);
  await search();
  await actions.click(await view.findByText(lang.t("roadId").replace("{id}", "91")));
  await actions.click(await view.findByText(lang.t("roadReport")));
  await actions.selectOptions(view.getByRole("combobox"), "DEBRIS");
  await actions.click(view.getByText(lang.t("continueAction")));
  await view.findByText(lang.t("roadRecorded"));
  expect(writes).toHaveLength(1);
  expect(await writes[0]?.json()).toEqual({ condition: "DEBRIS", water_depth_cm: null });
  view.unmount();
  const deniedView = reportSetup(denied, viewer, true, lang);
  await deniedView.search();
  await deniedView.actions.click(await deniedView.view.findByText(lang.t("roadId").replace("{id}", "91")));
  await deniedView.view.findByText(lang.t("roadHistory"));
  expect(deniedView.view.queryByText(lang.t("roadReport"))).toBeNull();
});

test("flood depth is bounded, retries reuse the key and only the server refresh changes conditions", async () => {
  const requests: Request[] = [];
  const { view, actions, search, hits, advance } = reportSetup(request => {
    requests.push(request);
    return requests.length === 1 ? new Response(null, { status: 503 }) : Response.json({ observation_id: 1 }, { status: 201 });
  });
  await search();
  await actions.click(await view.findByText(label));
  await actions.click(await view.findByText(t("roadReport")));
  await actions.selectOptions(view.getByRole("combobox"), "FLOODED");
  await actions.click(view.getByText(t("continueAction")));
  expect(requests).toHaveLength(0);
  const field = view.getByRole("textbox");
  await actions.type(field, "٢٠٠١");
  await actions.click(view.getByText(t("continueAction")));
  expect(requests).toHaveLength(0);
  await actions.clear(field);
  await actions.type(field, "٢٥");
  await actions.click(view.getByText(t("continueAction")));
  expect(requests).toHaveLength(1);
  expect(view.queryByText(t("roadRecorded"))).toBeNull();
  await actions.click(view.getByText(t("continueAction")));
  expect(requests).toHaveLength(1);
  advance();
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(t("roadRecorded"));
  expect(requests).toHaveLength(2);
  const key = requests[0]?.headers.get("Idempotency-Key");
  expect(key).toBeTruthy();
  expect(requests[1]?.headers.get("Idempotency-Key")).toBe(key);
  expect(await requests[1]?.json()).toEqual({ condition: "FLOODED", water_depth_cm: 25 });
  expect(hits.filter(url => url.pathname.endsWith("/roads"))).toHaveLength(2);
  expect(view.getByText(t("CLEAR"))).toBeTruthy();
});

test("closed or historical incidents cannot submit observations", async () => {
  const { view, actions, search } = reportSetup(denied, analyst, false);
  await search();
  await actions.click(await view.findByText(label));
  await view.findByText(t("roadHistory"));
  expect(view.queryByText(t("roadReport"))).toBeNull();
});

test("an active closure displays the hazard refusal even to an analyst", async () => {
  const { view, search, actions } = setup(url => url.pathname.endsWith("/91") ?
    Response.json({ ...segment, closing_alerts: [actor] }) : page([segment]), analyst);
  await search();
  await actions.click(await view.findByText(label));
  await view.findByText(t("errors.road_hazard_closed"));
  expect(view.queryByText(t("roadReport"))).toBeNull();
});

test("a direct segment link checks scope again and cannot reuse denied detail or history", async () => {
  const cache = new QueryClient();
  const scope = { channel: "web" as const, actor };
  cache.setQueryData([{ ...scope, incident }, "roads", 91, "detail"], { ...segment, closing_alerts: [actor] });
  const paths: string[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    paths.push(new URL(request.url).pathname);
    return Promise.resolve(denied());
  } });
  const view = render(<QueryClientProvider client={cache}>
    <RoadPanel user={viewer} client={client} incident={incident} scope={scope} locale={locale} writable
      navigation={{ selection: { incident, segment: 91, closed: true }, select: () => undefined }} />
  </QueryClientProvider>);
  expect(view.queryByText(actor)).toBeNull();
  await view.findByText(t("errors.permission_denied"));
  expect(view.queryByText(actor)).toBeNull();
  expect(view.queryByText(t("roadHistory"))).toBeNull();
  expect(paths).toEqual(["/api/v1/incidents/" + incident + "/roads/91"]);
});
