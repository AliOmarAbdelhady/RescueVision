// @vitest-environment jsdom
import { gateway, intent } from "@rescuevision/api";
import { citizenRequests } from "@rescuevision/api/src/citizen-requests";
import { language } from "@rescuevision/i18n";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { Help } from "./help";

const id = "01939a00-0000-7000-8000-0000000000f1";
const locale = language("ar");
const { t } = locale;
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

function setup() {
  vi.stubEnv("VITE_STORAGE_ORIGIN", "https://storage.example");
  const writes: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    writes.push(request);
    return Promise.resolve(writes.length === 1 ? new Response(null, { status: 502 }) : Response.json({ request_id: id }));
  } });
  const api = citizenRequests(client, 1, () => id);
  const createKey = vi.fn(() => id);
  const view = render(<Help api={api} submission={intent(createKey)} locale={locale} close={vi.fn()} />);
  return { writes, view, createKey, user: userEvent.setup() };
}

test("Arabic coordinates are bounded and a delivery retry sends the same request and key", async () => {
  const { writes, view, user, createKey } = setup();
  const send = view.getByRole("button", { name: t("helpSend") });
  expect(send.hasAttribute("disabled")).toBe(true);
  await user.click(view.getByRole("button", { name: t("INJURED") }));
  const latitude = view.getByLabelText(t("latitude"));
  await user.type(latitude, "٩١");
  await user.type(view.getByLabelText(t("longitude")), "٣١٫٢");
  await user.type(view.getByLabelText(t("sosAccuracy")), "٨");
  await user.type(view.getByLabelText(t("helpCount")), "٣");
  await user.click(send);
  await view.findByText(t("invalidField"));
  expect(writes).toHaveLength(0);
  await user.clear(latitude);
  await user.type(latitude, "٣٠");
  await user.click(send);
  await view.findByText(t("helpUnknown"));
  await user.click(view.getByRole("button", { name: t("retry") }));
  await view.findByText(t("helpReceipt"));
  expect(view.getByText(id)).toBeTruthy();
  expect(createKey).toHaveBeenCalledTimes(1);
  expect(writes).toHaveLength(2);
  for (const request of writes) {
    expect(request.headers.get("Idempotency-Key")).toBe(id);
    expect(await request.json()).toEqual({ location: { lat: 30, lon: 31.2 }, request_type: "INJURED",
      location_accuracy_m: 8, people_count: 3, description: null });
  }
});

test("an empty photo cannot issue an upload or block the request form", async () => {
  const { view, user, writes } = setup();
  await user.upload(view.getByLabelText(t("sosPhotoPick")), new File([], "empty.png", { type: "image/png" }));
  await view.findByText(t("invalidField"));
  expect(writes).toHaveLength(0);
  await user.click(view.getByRole("button", { name: t("MEDICAL") }));
  expect(view.getByRole("button", { name: t("helpSend") }).hasAttribute("disabled")).toBe(false);
});
