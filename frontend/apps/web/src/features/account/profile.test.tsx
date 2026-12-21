// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import { Account } from "./account";
import { storePortrait } from "./avatar";

const person = { id: "01939a00-0000-7000-8000-000000000002", email: "staff@example.org",
  full_name: "Mona Adel", phone: null, mfa_enabled: true, permissions: [], role_code: "ANALYST", agency: null };
const t = language("ar").t;

function setup() {
  const changes: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    if (request.method === "PATCH") {
      changes.push(request);
      return Promise.resolve(Response.json({ me: { ...person, full_name: "منى عادل", phone: "+20123" }, signed_out: false }));
    }
    return Promise.resolve(request.method === "GET" ? Response.json(person) : new Response(null, { status: 204 }));
  } });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <Account client={client} locale={language("ar")} />
  </QueryClientProvider>);
  return { view, changes, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("a staff profile changes only editable contact details and keeps localized input", async () => {
  const { view, user, changes } = setup();
  const name = await view.findByLabelText(t("full_name"));
  const phone = view.getByLabelText(t("phone"));
  expect(await view.findByText(t("profileMfaOn"))).toBeTruthy();
  expect(view.queryByLabelText(t("email"))).toBeNull();
  await user.clear(name);
  await user.type(name, "منى عادل");
  await user.type(phone, "+٢٠١٢٣");
  await user.click(view.getByRole("button", { name: t("save") }));
  await view.findByText(t("done"));
  expect(changes).toHaveLength(1);
  expect(await changes[0]?.json()).toEqual({ full_name: "منى عادل", phone: "+20123" });
  expect(view.getByDisplayValue("منى عادل")).toBeTruthy();
});

test("the portrait is scoped to this account, rejects invalid replacements and clears on sign-out", async () => {
  const items = new Map<string, string>();
  vi.stubGlobal("sessionStorage", { setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key), getItem: (key: string) => items.get(key) ?? null });
  storePortrait("other", "data:image/jpeg;base64,AA==");
  storePortrait(person.id, "data:image/jpeg;base64,BA==");
  const { view, user, changes } = setup();
  const input = await view.findByLabelText(t("profilePhoto"));
  expect(view.container.querySelector("#profile img")?.getAttribute("src")).toBe("data:image/jpeg;base64,BA==");
  fireEvent.change(input, { target: { files: [new File([], "bad.png", { type: "image/png" })] } });
  await view.findByText(t("profilePhotoInvalid"));
  expect(changes).toHaveLength(0);
  await user.click(view.getByRole("button", { name: t("logout") }));
  await view.findByLabelText(t("email"));
  expect([...items.values()]).toEqual(["data:image/jpeg;base64,AA=="]);
});

test("the profile deep link keeps its DOM target during password changes", async () => {
  const { view, user } = setup();
  const security = await view.findByRole("button", { name: t("change") });
  const target = view.container.querySelector("#profile");
  expect(target).toBeTruthy();
  await user.click(security);
  expect(await view.findByLabelText(t("current_password"))).toBeTruthy();
  expect(view.container.querySelector("#profile")).toBe(target);
  await user.click(view.getByRole("button", { name: t("edit") }));
  expect(await view.findByLabelText(t("full_name"))).toBeTruthy();
  expect(view.container.querySelector("#profile")).toBe(target);
});

test("reloading a profile link and leaving the password form clears sensitive inputs", async () => {
  window.history.replaceState(null, "", "#profile");
  try {
    const { view, user } = setup();
    await user.click(await view.findByRole("button", { name: t("change") }));
    expect(view.container.querySelector("#profile[data-open]")).toBeTruthy();
    await user.type(await view.findByLabelText(t("current_password")), "draft");
    window.history.replaceState(null, "", "#workspace");
    fireEvent(window, new HashChangeEvent("hashchange"));
    expect(view.container.querySelector("#profile[data-open]")).toBeNull();
    expect(view.queryByDisplayValue("draft")).toBeNull();
  } finally {
    window.history.replaceState(null, "", "/");
  }
});
