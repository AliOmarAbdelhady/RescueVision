// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { citizenSession } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { RequestHistory } from "./history";

const locale = language("ar");
const { t } = locale;
const row = {
  id: "01939a00-0000-7000-8000-0000000000a1", request_type: "INJURED",
  created_at: "2026-12-15T09:00:00Z", status: "RECEIVED", rejection_reason: null,
};

afterEach(cleanup);

async function setup(reply: (url: URL) => Response) {
  const reads: URL[] = [];
  const session = citizenSession("https://console.example", {
    read: () => Promise.resolve(JSON.stringify({ access_token: "fixture", expires_at: "2099-01-01T00:00:00Z" })),
    write: () => Promise.resolve(), remove: () => Promise.resolve(),
  }, request => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/me")) return Promise.resolve(Response.json({ preferred_language: "ar", phone_verified_at: null }));
    reads.push(url);
    return Promise.resolve(reply(url));
  });
  await session.restore();
  const close = vi.fn();
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <RequestHistory api={session.requests()} locale={locale} close={close} />
  </QueryClientProvider>);
  return { view, reads, close, session, user: userEvent.setup() };
}

test("only an explicit status check reads details and updates the collapsed Arabic row", async () => {
  const { view, user, reads } = await setup(url => url.pathname.endsWith(row.id)
    ? Response.json({ ...row, status: "REJECTED", rejection_reason: "خارج النطاق" })
    : Response.json({ items: [row], next_cursor: null }));
  await view.findByText(t("citizenReceived"));
  expect(reads).toHaveLength(1);
  await user.click(view.getByRole("button", { name: t("citizenDetails"), expanded: false }));
  await view.findByText("خارج النطاق");
  await user.click(view.getByRole("button", { name: t("citizenDetails"), expanded: true }));
  expect(view.getByText("خارج النطاق")).toBeTruthy();
  expect(reads.map(url => url.pathname)).toEqual(["/api/v1/citizen/requests", "/api/v1/citizen/requests/" + row.id]);
});

test("older pages stay bounded and the first page can be restored", async () => {
  const { view, user, reads } = await setup(url => {
    const page = Number(url.searchParams.get("cursor")?.split(".")[0] ?? 1);
    return Response.json({ items: [{ ...row, id: row.id.slice(0, -1) + String(page) }],
      next_cursor: page < 3 ? String(page + 1) + ".page" : null });
  });
  await user.click(await view.findByText(t("more")));
  await view.findByText(row.id.replace("a1", "a2"));
  await user.click(view.getByText(t("more")));
  await view.findByText(row.id.replace("a1", "a3"));
  expect(view.queryByText(row.id)).toBeNull();
  await user.click(view.getByText(t("firstPage")));
  await view.findByText(row.id);
  expect(reads.map(url => url.searchParams.get("cursor"))).toEqual([null, "2.page", "3.page", null]);
});

test("an empty history offers a return path without reading any details", async () => {
  const { view, user, reads, close } = await setup(() => Response.json({ items: [], next_cursor: null }));
  await view.findByText(t("noRecords"));
  await user.click(view.getByText(t("citizenBack")));
  expect(close).toHaveBeenCalledOnce();
  expect(reads).toHaveLength(1);
});

test("a replaced session cannot expose cached history on refresh", async () => {
  const { view, session, user, reads } = await setup(() => Response.json({ items: [row], next_cursor: null }));
  await view.findByText(row.id);
  await session.restore();
  await user.click(view.getByText(t("refresh")));
  await view.findByText(t("errors.unauthenticated"));
  expect(view.queryByText(row.id)).toBeNull();
  expect(reads).toHaveLength(1);
});
