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
  role_code: "COMMANDER", agency: null, permissions: ["incident.view"] };
const page = (items: unknown[]) => Response.json({ items, next_cursor: null });
const denied = () => Response.json({ code: "permission_denied", status: 403, message_key: "errors.permission_denied" },
  { status: 403, headers: { "content-type": "application/problem+json" } });

function setup(reply: (url: URL) => Response, user = viewer) {
  const hits: URL[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const url = new URL(request.url);
    hits.push(url);
    return Promise.resolve(reply(url));
  } });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <RoadPanel user={user} scope={{ channel: "web", actor }} client={client} incident={incident} locale={locale} />
  </QueryClientProvider>);
  const actions = userEvent.setup();
  async function search(east = "٣١.٠١") {
    await actions.click(view.getByText(t("roadArea")));
    for (const [name, value] of [["west", "٣١"], ["south", "٣٠"], ["east", east], ["north", "٣٠.٠١"]] as const) {
      await actions.type(view.getByLabelText(t(name)), value);
    }
    await actions.click(view.getByText(t("continueAction")));
  }
  return { view, actions, hits, search };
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
