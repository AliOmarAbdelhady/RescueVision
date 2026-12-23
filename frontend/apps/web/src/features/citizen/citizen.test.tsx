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
  await view.findByText(t("citizenProfile"), undefined, { timeout: 4000 });
  await user.click(view.getByRole("button", { name: t("logout") }));
  await view.findByText(t("citizenPhone"));
  expect(view.queryByText(t("citizenProfile"))).toBeNull();
  expect(await calls[0]?.json()).toMatchObject({ phone: "+201000000001" });
  expect(await calls[1]?.json()).toMatchObject({ code: "123456" });
  expect(calls.map(request => request.credentials)).toEqual(Array<string>(4).fill("omit"));
  expect(calls.map(request => request.headers.has("Authorization"))).toEqual([false, false, true, true]);
});

test("a citizen has five tries, then asks for a new message with the number kept", async () => {
  const { t } = language("en");
  let answers = 0;
  vi.spyOn(window, "fetch").mockImplementation(input => Promise.resolve((input as Request).url.endsWith("/request")
    ? Response.json({ challenge_id: "01939a00-0000-7000-8000-000000000001" })
    : (answers++, Response.json({ code: "invalid_token", status: 401, message_key: "errors.invalid_token" },
      { status: 401, headers: { "content-type": "application/problem+json" } }))));
  const user = userEvent.setup();
  const view = render(<Citizen locale={language("en")} leave={vi.fn()} />);
  await user.type(view.getByLabelText(t("citizenPhone")), "+201000000001");
  await user.click(view.getByRole("button", { name: t("citizenSend") }));
  const field = await view.findByLabelText(t("citizenCode"));
  for (let attempt = 1; attempt < 5; attempt++) {
    await user.type(field, `12345${String(attempt)}`);
    await view.findByText(t("codeWrong") + " " + t("codeAgainSms"), undefined, { timeout: 4000 });
    expect(field).toHaveProperty("value", "");
    expect(answers).toBe(attempt);
  }
  await user.type(field, "123459");
  await view.findByText(t("codeSpent"), undefined, { timeout: 4000 });
  expect(await view.findByLabelText(t("citizenPhone"), undefined, { timeout: 4000 })).toHaveProperty("value", "+201000000001");
  expect(answers).toBe(5);
}, 15000);
