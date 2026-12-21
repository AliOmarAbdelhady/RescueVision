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
const compared = (report: string) => t("compareReport").replace("{ref}", report.slice(-6).toUpperCase());
const viewer: Profile = { id, email: "v@example.org", full_name: "Viewer", phone: null, role_code: "ANALYST",
  agency: null, mfa_enabled: false, permissions: ["incident.view", "case.verify"] };
const citizenId = "01939a00-0000-7000-8000-0000000000c9";
const row = {
  id, citizen_id: citizenId, request_type: "TRAPPED", status: "RECEIVED", created_at: "2026-12-15T09:00:00Z",
  location: { lat: 30, lon: 31 }, location_accuracy_m: 5, people_count: 2, rejection_reason: null,
  description: "عند الجسر", media_ids: [], candidates: [incident],
};
const page = (items: unknown[], next_cursor: string | null = null) => Response.json({ items, next_cursor });
function setup(reply: (url: URL, request: Request) => Response | Promise<Response>, intakeId?: string, user = viewer, cache = new QueryClient(), writable = true, activeLocale = locale) {
  const hits: URL[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    const url = new URL(request.url);
    hits.push(url);
    return Promise.resolve(reply(url, request));
  } });
  function Screen() {
    const [selection, select] = useState<Selection>(incidentSearch({ incident, intakeId }));
    return <IntakePanel writable={writable} client={client} incident={incident} scope={{ channel: "web", actor: id }} user={user}
      locale={activeLocale} navigation={{ selection, select }} />;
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
  const report = await view.findByText(id.slice(-6).toUpperCase());
  expect(view.queryByText(row.description)).toBeNull();
  expect(hits[0]?.pathname).toBe("/api/v1/incidents/" + incident + "/citizen-requests");
  await actions.click(view.getByText(t("more")));
  await view.findByText(incident.slice(-6).toUpperCase());
  expect(hits[1]?.searchParams.get("cursor")).toBe("next.cursor");
  await actions.click(report);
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
  await actions.click(await view.findByText(compared(incident)));
  await view.findByText("بلاغ سابق");
  expect(view.getByText(row.description)).toBeTruthy();
  expect(hits).toHaveLength(2);
  expect(view.queryByRole("button", { name: compared(id) })).toBeNull();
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
  await actions.click(await view.findByText(compared(incident)));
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

test.each(["intakeNew", "intakeReject", "intakeDuplicate", "intakeLink"] as const)("confirm %s once then refresh the current outcome", async action => {
  const status = { intakeNew: "CONVERTED", intakeReject: "REJECTED", intakeDuplicate: "DUPLICATE", intakeLink: "VERIFIED" }[action];
  const writes: Request[] = [];
  const { view, actions } = setup((url, request) => {
    if (request.method === "POST") {
      writes.push(request);
      return Response.json({ request_id: id, status, case_id: action === "intakeNew" || action === "intakeLink" ? example.id : null });
    }
    if (url.pathname.endsWith("/cases")) return page([example]);
    if (url.pathname.includes("/cases/")) return Response.json(example);
    if (url.pathname.endsWith(incident)) return Response.json({ ...row, id: incident, candidates: [] });
    return Response.json(writes.length ? { ...row, status, description: "تمت المراجعة" } : row);
  }, id);
  await view.findByText(citizenId);
  if (action === "intakeDuplicate") await actions.click(view.getByText(compared(incident)));
  if (action === "intakeLink") {
    await actions.click(view.getByText(t("compareCases")));
    await actions.click(await view.findByText(example.code));
  }
  await actions.click(await view.findByText(t(action)));
  expect(writes).toHaveLength(0);
  if (action === "intakeReject") {
    await actions.click(view.getByText(t("continueAction")));
    expect(writes).toHaveLength(0);
    await actions.type(view.getByLabelText(t("intakeReason")), " مرفوض ");
  }
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText("تمت المراجعة");
  expect(view.queryByText(t("intakeNew"))).toBeNull();
  expect(writes).toHaveLength(1);
  const endpoint = action === "intakeDuplicate" ? "duplicate" : action === "intakeReject" ? "reject" : "verify";
  expect(writes[0]?.url).toContain("/citizen-requests/" + id + "/" + endpoint);
  expect(await writes[0]?.json()).toEqual({
    intakeDuplicate: { duplicate_of_id: incident }, intakeReject: { reason: "مرفوض" },
    intakeNew: { outcome: "NEW_CASE", people_count: 2, triage: "UNTRIAGED" },
    intakeLink: { outcome: "LINK_CASE", existing_case_id: example.id },
  }[action]);
});

test("unverified receipt requires fresh review before any other decision", async () => {
  const { view, actions } = setup((_, request) => Response.json(request.method === "GET" ? row
    : { request_id: incident, status: "CONVERTED", case_id: id }), id);
  await actions.click(await view.findByText(t("intakeNew")));
  await actions.click(view.getByText(t("continueAction")));
  await view.findByText(new RegExp(t("intakeRecheck")));
  expect(view.queryByText(t("intakeReject"))).toBeNull();
  await actions.click(view.getByText(t("refresh")));
  await view.findByText(t("intakeNew"));
});

test("read-only participation hides decisions", async () => {
  const { view } = setup(() => Response.json(row), id, viewer, new QueryClient(), false);
  await view.findByText(row.description);
  expect(view.queryByText(t("intakeNew"))).toBeNull();
  expect(view.queryByText(t("intakeReject"))).toBeNull();
});

test("another reviewer wins and the stale report cannot be submitted again", async () => {
  let writes = 0;
  const { view, actions } = setup((_, request) => {
    if (request.method === "GET") return Response.json(writes ? { ...row, status: "REJECTED", rejection_reason: "مكرر" } : row);
    writes++;
    return Response.json({ status: 409, code: "citizen_request_decided", message_key: "errors.citizen_request_decided" },
      { status: 409, headers: { "content-type": "application/problem+json" } });
  }, id);
  await actions.click(await view.findByText(t("intakeNew")));
  await actions.click(view.getByText(t("continueAction")));
  expect((await view.findByRole("alert")).textContent).toContain(t("errors.citizen_request_decided"));
  expect(view.queryByText(t("intakeReject"))).toBeNull();
  await actions.click(view.getByText(t("refresh")));
  await view.findByText("مكرر");
  expect(view.queryByText(t("intakeNew"))).toBeNull();
  expect(writes).toBe(1);
});

test.each(["ar", "en"] as const)("OD-31 converts a citizen request to a hazard or road observation in %s", async tag => {
  const active = language(tag);
  const hazardWrites: Request[] = [];
  const hazardView = setup((_, request) => {
    if (request.method === "POST") {
      hazardWrites.push(request);
      return Response.json({ request_id: id, status: "CONVERTED", hazard_id: incident });
    }
    return Response.json(hazardWrites.length ? { ...row, status: "CONVERTED" } : row);
  }, id, viewer, new QueryClient(), true, active);
  await hazardView.actions.click(await hazardView.view.findByText(active.t("intakeHazard")));
  await hazardView.actions.selectOptions(hazardView.view.getByRole("combobox", { name: active.t("hazardKind") }), "FLOOD_WATER");
  await hazardView.actions.selectOptions(hazardView.view.getByRole("combobox", { name: active.t("severity") }), "4");
  await hazardView.actions.type(hazardView.view.getByLabelText(active.t("hazardWater")), "30");
  await hazardView.actions.click(hazardView.view.getByText(active.t("continueAction")));
  await hazardView.view.findByText(new RegExp(active.t("citizenConverted")));
  expect(await hazardWrites[0]?.json()).toEqual({ outcome: "HAZARD", hazard_type: "FLOOD_WATER", severity: 4, water_depth_cm: 30 });
  hazardView.view.unmount();

  const roadWrites: Request[] = [];
  const roadView = setup((_, request) => {
    if (request.method === "POST") {
      roadWrites.push(request);
      return Response.json({ request_id: id, status: "CONVERTED", observation_id: 77 });
    }
    return Response.json(roadWrites.length ? { ...row, status: "CONVERTED" } : row);
  }, id, viewer, new QueryClient(), true, active);
  await roadView.actions.click(await roadView.view.findByText(active.t("intakeRoad")));
  await roadView.actions.type(roadView.view.getByLabelText(active.t("roadSegmentId")), "91");
  await roadView.actions.selectOptions(roadView.view.getByRole("combobox", { name: active.t("roadCondition") }), "FLOODED");
  await roadView.actions.type(roadView.view.getByLabelText(active.t("roadDepth")), "40");
  await roadView.actions.click(roadView.view.getByText(active.t("continueAction")));
  await roadView.view.findByText(new RegExp(active.t("citizenConverted")));
  expect(await roadWrites[0]?.json()).toEqual({ outcome: "ROAD_OBSERVATION", segment_id: 91, road_condition: "FLOODED", water_depth_cm: 40 });
});
