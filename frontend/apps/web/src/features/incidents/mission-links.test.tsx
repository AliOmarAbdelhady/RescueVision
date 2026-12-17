// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import { row } from "./case-fixture";
import Links from "./mission-links";

const mission = "01939a00-0000-7000-8000-0000000000f3";
const incident = row.incident_id;
const cache = new QueryClient();
afterEach(() => { cleanup(); cache.clear(); });

test.each(["ar", "en"])("mission matches paginate through empty pages and disappear on denial (%s)", async code => {
  const locale = language(code);
  const select = vi.fn();
  let denied = false;
  const requests: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    requests.push(request);
    return Promise.resolve(denied ? new Response(null, { status: 403 }) :
      new URL(request.url).searchParams.has("cursor") ? Response.json({ items: [{ ...row, assigned_mission_id: mission }], next_cursor: null }) :
        Response.json({ items: [{ ...row, id: mission, code: "other" }], next_cursor: "next.page" }));
  } });
  const view = render(<QueryClientProvider client={cache}>
    <Links locale={locale} client={client} scope={{ channel: "web", actor: incident }}
      navigation={{ selection: { mission, incident }, select }} incident={incident} mission={mission} />
  </QueryClientProvider>);
  expect(view.getByText(locale.t("loading"))).toBeTruthy();
  await view.findByText(locale.t("missionCaseEmpty"));
  expect(view.queryByText("other")).toBeNull();
  await userEvent.click(view.getByText(locale.t("more")));
  await userEvent.click(await view.findByText(row.code));
  expect(select).toHaveBeenCalledWith({ mission, incident, caseId: row.id });
  expect(requests.map(request => request.method)).toEqual(["GET", "GET"]);
  denied = true;
  await cache.invalidateQueries();
  await view.findByRole("alert");
  expect(view.queryByText(row.code)).toBeNull();
});
