// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { language } from "@rescuevision/i18n";
import Citizen from "./citizen";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

test.each(["ar", "en"])("citizen sign-in isolates the session and clears private views on logout in %s", async code => {
  const locale = language(code);
  const { t } = locale;
  const calls: Request[] = [];
  vi.spyOn(window, "fetch").mockImplementation(input => {
    const request = input as Request;
    calls.push(request.clone());
    const path = new URL(request.url).pathname.split("/").at(-1);
    return Promise.resolve(Response.json(path === "request" ? { challenge_id: "01939a00-0000-7000-8000-000000000001" } :
      path === "verify" ? { access_token: "test-citizen", expires_at: new Date(Date.now() + 60000).toISOString() } :
      path === "me" ? { preferred_language: locale.locale, phone_verified_at: null } : { revoked: true }));
  });
  const user = userEvent.setup();
  const view = render(<Citizen locale={locale} leave={vi.fn()} />);
  await user.type(view.getByLabelText(t("citizenPhone")), "+٢٠١٠٠٠٠٠٠٠٠١");
  await user.click(view.getByRole("button", { name: t("citizenSend") }));
  await user.type(await view.findByLabelText(t("citizenCode")), "١٢٣٤٥٦");
  await user.click(view.getByRole("button", { name: t("mfaVerify") }));
  await view.findByText(t("citizenProfile"));
  await user.click(view.getByRole("button", { name: t("logout") }));
  await view.findByText(t("citizenPhone"));
  expect(view.queryByText(t("citizenProfile"))).toBeNull();
  expect(await calls[0]?.json()).toMatchObject({ phone: "+201000000001" });
  expect(await calls[1]?.json()).toMatchObject({ code: "123456" });
  expect(calls.map(request => request.credentials)).toEqual(Array<string>(4).fill("omit"));
  expect(calls.map(request => request.headers.has("Authorization"))).toEqual([false, false, true, true]);
});
