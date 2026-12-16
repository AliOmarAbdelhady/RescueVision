// @vitest-environment jsdom
import { row as example } from "./case-fixture";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import { useState } from "react";
import IntakePanel from "./intake";
import { incidentSearch, type Selection } from "./search";

const incident = "01939a00-0000-7000-8000-0000000000f1";
const id = "01939a00-0000-7000-8000-0000000000a1";
const locale = language("ar");
const { t } = locale;
const viewer: Profile = { id, email: "v@example.org", full_name: "Viewer", phone: null, role_code: "ANALYST",
  agency: null, mfa_enabled: false, permissions: ["incident.view", "case.verify"] };
const row = {
  id, request_type: "TRAPPED", status: "RECEIVED", created_at: "2026-12-15T09:00:00Z",
  location: { lat: 30, lon: 31 }, location_accuracy_m: 5, people_count: 2, rejection_reason: null,
  description: "عند الجسر", media_ids: [], candidates: [incident],
};
const page = (items: unknown[], next_cursor: string | null = null) => Response.json({ items, next_cursor });
function setup(reply: (url: URL, request: Request) => Response | Promise<Response>, intakeId?: string, user = viewer, cache = new QueryClient()) {
  const hits: URL[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const url = new URL(request.url);
    hits.push(url);
    return Promise.resolve(reply(url, request));
  } });
  function Screen() {
    const [selection, select] = useState<Selection>(incidentSearch({ incident, intakeId }));
    return <IntakePanel client={client} incident={incident} scope={{ channel: "web", actor: id }} user={user}
      locale={locale} navigation={{ selection, select }} />;
  }
  const view = render(<QueryClientProvider client={cache}><Screen /></QueryClientProvider>);
  return { view, hits, actions: userEvent.setup() };
}
afterEach(cleanup);

test("Arabic intake pages summaries and inspects only the selected report", async () => {
  const { view, hits, actions } = setup(url => url.pathname.endsWith(id) ? Response.json(row)
    : url.searchParams.has("cursor") ? page([{ ...row, id: incident }]) : page([row], "next.cursor"));
  expect(hits).toHaveLength(0);
  await actions.click(view.getByText(t("intakeQueue")));
  await view.findByText(id);
  expect(view.queryByText(row.description)).toBeNull();
  expect(hits[0]?.pathname).toBe("/api/v1/incidents/" + incident + "/citizen-requests");
  await actions.click(view.getByText(t("more")));
  await view.findByText(incident);
  expect(hits[1]?.searchParams.get("cursor")).toBe("next.cursor");
  await actions.click(view.getByText(id));
  await view.findByText(row.description);
  expect(view.getByText(new RegExp(t("intakeCandidates")))).toBeTruthy();
  expect(hits).toHaveLength(3);
});

test.each([403, 404])("a cached report stays hidden through fresh denial %s", async status => {
  const cache = new QueryClient();
  const first = setup(() => Response.json(row), id, viewer, cache);
  await first.view.findByText(row.description);
  first.view.unmount();
  let resolve: (result: Response) => void = () => { throw new Error("Uninitialized response"); };
  const pending = new Promise<Response>(finish => { resolve = finish; });
  const { view } = setup(() => pending, id, viewer, cache);
  expect(view.queryByText(row.description)).toBeNull();
  resolve(new Response(null, { status }));
  await view.findByRole("alert");
  expect(view.queryByText(row.description)).toBeNull();
});

test("verification permission is required even with a direct link", () => {
  const { hits, view } = setup(() => Response.json(row), id, { ...viewer, permissions: ["incident.view"] });
  expect(hits).toHaveLength(0);
  expect(view.queryByRole("region")).toBeNull();
  expect(incidentSearch({ incident, intakeId: "broken" }).intakeId).toBeUndefined();
});

test("a mismatched report ID fails closed", async () => {
  const { view } = setup(() => Response.json({ ...row, id: incident }), id);
  await view.findByRole("alert");
  expect(view.queryByText(row.description)).toBeNull();
});

test("only an explicitly chosen earlier report loads, without recursive suggestions", async () => {
  const { view, hits, actions } = setup(url => Response.json(url.pathname.endsWith(id) ? row
    : { ...row, id: incident, candidates: [id], description: "بلاغ سابق" }), id);
  await actions.click(await view.findByText(incident));
  await view.findByText("بلاغ سابق");
  expect(view.getByText(row.description)).toBeTruthy();
  expect(hits).toHaveLength(2);
  expect(view.queryByRole("button", { name: id })).toBeNull();
  await actions.click(view.getByText(t("compareStop")));
  expect(view.queryByText("بلاغ سابق")).toBeNull();
});

test("compare an open case against the visible report and show the refreshed link", async () => {
  const { view, hits, actions } = setup(url => {
    if (url.pathname.endsWith("/cases")) return page([example]);
    if (url.pathname.includes("/cases/")) return Response.json({ ...example, citizen_request_id: incident });
    return Response.json(row);
  }, id);
  await actions.click(await view.findByText(t("compareCases")));
  await actions.click(await view.findByText(example.code));
  await view.findByText(t("compareLinked"));
  expect(view.getByText(row.description)).toBeTruthy();
  expect(hits[1]?.searchParams.get("open_only")).toBe("true");
  expect(hits).toHaveLength(3);
});

test("denied candidate stays hidden while the current report remains visible", async () => {
  const { view, actions } = setup(url => url.pathname.endsWith(id) ? Response.json(row) : new Response(null, { status: 403 }), id);
  await actions.click(await view.findByText(incident));
  await view.findByRole("alert");
  expect(view.getByText(row.description)).toBeTruthy();
});

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

test.each([200, 403])("explicit citizen photo is revoked on a changed or denied report (%s)", async status => {
  const origin = "https://storage.example";
  vi.stubEnv("VITE_STORAGE_ORIGIN", origin);
  const revoke = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static override createObjectURL() { return "blob:preview"; }
    static override revokeObjectURL(value: string) { revoke(value); }
  });
  const get = vi.fn().mockResolvedValue(new Response("photo", { headers: { "content-type": "image/jpeg", "content-length": "5" } }));
  vi.stubGlobal("fetch", get);
  let initial = true;
  const { view, hits, actions } = setup(url => {
    if (url.pathname.endsWith("/download-url")) return Response.json({ expires_in: 60,
      url: origin + "/bucket/citizens/" + id + "/media/" + incident + "?X-Amz-Signature=test" });
    if (initial) return Response.json({ ...row, media_ids: [incident] });
    return status === 403 ? new Response(null, { status }) : Response.json({ ...row, description: "جديد" });
  }, id);
  await view.findByText(row.description);
  expect(hits).toHaveLength(1);
  expect(get).not.toHaveBeenCalled();
  await actions.click(view.getByText(t("intakePhoto").replace("{number}", (1).toLocaleString(locale.locale))));
  expect((await view.findByRole("img")).getAttribute("src")).toBe("blob:preview");
  expect(hits[1]?.pathname).toBe("/api/v1/media/" + incident + "/download-url");
  initial = false;
  await actions.click(view.getByText(t("refresh")));
  if (status === 403) await view.findByRole("alert");
  else await view.findByText("جديد");
  expect(view.queryByRole("img")).toBeNull();
  expect(revoke).toHaveBeenCalledWith("blob:preview");
  expect(get).toHaveBeenCalledTimes(1);
});
