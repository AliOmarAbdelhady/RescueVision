import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react-native";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { OffersPanel } from "../src/features/inbox/offers";

const id = "01939a00-0000-7000-8000-0000000000a1";
const incident = "01939a00-0000-7000-8000-0000000000f1";
const user: Profile = { id, email: "r@example.org", full_name: "Responder", phone: null, role_code: "FIELD_RESPONDER",
  agency: null, mfa_enabled: false, permissions: ["incident.view"] };
const offer = { id, kind: "STAFF", version: 2, invited_at: "2026-12-19T09:00:00Z", expires_at: "2099-12-20T09:00:00Z" };
let cache: QueryClient;
beforeEach(() => { cache = new QueryClient(); });
afterEach(async () => { await cleanup(); cache.clear(); });

async function setup(code: string, answer: () => Response) {
  const writes: Request[] = [];
  let open = true;
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    if (request.method === "GET") return Promise.resolve(Response.json({ items: open ? [offer] : [], next_cursor: null }));
    writes.push(request.clone());
    const response = answer();
    if (response.ok) open = false;
    return Promise.resolve(response);
  } });
  const locale = language(code);
  const view = await render(<QueryClientProvider client={cache}><OffersPanel client={client} user={user} locale={locale} /></QueryClientProvider>);
  return { view, writes, t: locale.t };
}

test.each(["en", "ar"])("a responder accepts an offer in two steps (%s)", async code => {
  const { view, writes, t } = await setup(code, () => Response.json({ id, kind: "STAFF", accepted: true, incident_id: incident }));
  expect(await view.findByText(t("offerSTAFF"))).toBeTruthy();
  await fireEvent.press(view.getByText(t("offerAccept")));
  expect(writes).toHaveLength(0);
  await fireEvent.press(view.getByText(t("continueAction")));
  expect(await view.findByText(t("offerNone"))).toBeTruthy();
  expect(await writes[0]?.json()).toEqual({ accept: true, version: 2 });
});

test("an offer that ended is explained and stays unanswered", async () => {
  const { view, writes, t } = await setup("ar", () => Response.json({ code: "invitation_not_open", message_key: "errors.invitation_not_open", status: 409 },
    { status: 409, headers: { "content-type": "application/problem+json" } }));
  await fireEvent.press(await view.findByText(t("offerDecline")));
  await fireEvent.press(view.getByText(t("continueAction")));
  expect(await view.findByText(t("errors.invitation_not_open"))).toBeTruthy();
  await waitFor(() => { expect(view.getByText(t("offerAccept"))).toBeTruthy(); });
  expect(writes).toHaveLength(1);
});
