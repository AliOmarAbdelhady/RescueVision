import { fireEvent, render } from "@testing-library/react-native";
import { citizenSession } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { RequestHistory } from "../src/features/citizen/history";

const locale = language("ar");
const { t } = locale;
const id = "01939a00-0000-7000-8000-0000000000a1";
const row = { id, created_at: "2026-12-15T09:00:00Z", request_type: "INJURED", status: "RECEIVED", rejection_reason: null };
const page = (items: typeof row[]) => Response.json({ items, next_cursor: null });
async function setup(reply: (url: URL) => Response) {
  const seen: Request[] = [];
  const session = citizenSession("https://example.org", {
    read: () => Promise.resolve(JSON.stringify({ access_token: "local-fixture", expires_at: "2099-01-01T00:00:00Z" })),
    write: jest.fn(), remove: jest.fn(),
  }, request => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/me")) return Promise.resolve(Response.json({ preferred_language: "ar", phone_verified_at: null }));
    seen.push(request);
    return Promise.resolve(reply(url));
  });
  await session.restore();
  const view = await render(<RequestHistory locale={locale} session={session} close={jest.fn()} />);
  return { session, view, seen };
}

test("unmatched requests retain received status and only an explicit check reads a reason", async () => {
  const { view, seen } = await setup(url => url.pathname.endsWith(id)
    ? Response.json({ ...row, status: "REJECTED", rejection_reason: "خارج النطاق" }) : page([row]));
  await view.findByText(t("citizenReceived"));
  expect(seen).toHaveLength(1);
  expect(seen[0]?.url).toContain("/citizen/requests?limit=25");
  await fireEvent.press(view.getByText(t("citizenDetails")));
  await view.findByText("خارج النطاق");
  expect(view.queryByText(t("citizenReceived"))).toBeNull();
  await fireEvent.press(view.getByText(t("citizenDetails")));
  expect(view.queryByText(t("citizenReceived"))).toBeNull();
  expect(view.getByText("خارج النطاق")).toBeTruthy();
  expect(seen).toHaveLength(2);
  expect(seen[1]?.url).toContain("/citizen/requests/" + id);
  expect(seen.every(request => request.headers.get("Authorization") === "Bearer local-fixture")).toBe(true);
});

test("an old request view cannot refresh through a later proof", async () => {
  const { view, seen, session } = await setup(() => page([row]));
  await view.findByText(t("citizenReceived"));
  await session.restore();
  await fireEvent.press(view.getByText(t("refresh")));
  await view.findByText(t("errors.unauthenticated"));
  expect(view.queryByText(id)).toBeNull();
  expect(seen).toHaveLength(1);
});

test("an empty history makes no detail calls", async () => {
  const { view, seen } = await setup(() => page([]));
  await view.findByText(t("noRecords"));
  expect(seen).toHaveLength(1);
});

test("a mismatched detail cannot reveal a rejection reason", async () => {
  const { view } = await setup(url => url.pathname.endsWith(id) ? Response.json({
    ...row, id: id.replace("a1", "b2"), status: "REJECTED", rejection_reason: "مخفي",
  }) : page([row]));
  await fireEvent.press(await view.findByText(t("citizenDetails")));
  await view.findByText(t("errors.unknown"));
  expect(view.queryByText("مخفي")).toBeNull();
});
