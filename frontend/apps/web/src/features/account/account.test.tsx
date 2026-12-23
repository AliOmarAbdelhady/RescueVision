// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import { Skeleton } from "@rescuevision/ui";
import { Account } from "./account";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

// The boxes finish one short turn before the next page.
const slow = { timeout: 4000 };

function screen(send: (request: Request) => Promise<Response>) {
  const client = gateway({ baseUrl: "https://console.example", send });
  return render(<QueryClientProvider client={new QueryClient()}>
    <Account client={client} locale={language("ar")} waiting={<Skeleton label={language("ar").t("loading")}>{null}</Skeleton>}>
      {(_, identity) => <><nav>{identity}</nav><span>protected</span></>}
    </Account>
  </QueryClientProvider>);
}

test("Arabic login preserves input after a denial and validates before sending", async () => {
  const user = userEvent.setup();
  const send = vi.fn(() => Promise.resolve(Response.json({
    code: "invalid_credentials", status: 401, message_key: "errors.invalid_credentials",
  }, { status: 401, headers: { "content-type": "application/problem+json" } })));
  const view = screen(send);
  const email = await view.findByLabelText("البريد الإلكتروني للعمل");
  const submit = view.getByRole("button", { name: "تسجيل الدخول" });
  await user.click(submit);
  expect(send).toHaveBeenCalledTimes(1);
  await user.type(email, "user@example.org");
  await user.type(view.getByLabelText("كلمة المرور"), "example password");
  await user.click(submit);
  expect(await view.findByText("البريد الإلكتروني أو كلمة المرور غير صحيحة")).toBeTruthy();
  expect(view.getByDisplayValue("user@example.org")).toBeTruthy();
  expect(send).toHaveBeenCalledTimes(2);
});

test("loading and access denial never expose account fields", async () => {
  vi.stubGlobal("localStorage", { getItem: () => "yes", setItem: vi.fn(), removeItem: vi.fn() });
  const view = screen(() => Promise.resolve(new Response(null, { status: 403 })));
  expect(view.getByRole("status")).toBeTruthy();
  expect(view.queryByRole("textbox")).toBeNull();
  expect(await view.findByRole("alert")).toBeTruthy();
  expect(view.queryByRole("textbox")).toBeNull();
});

test("a first visitor can type while the session is still being checked", async () => {
  const user = userEvent.setup();
  const view = screen(() => new Promise<Response>(() => undefined));
  await user.type(view.getByLabelText("البريد الإلكتروني للعمل"), "user@example.org");
  expect(view.getByDisplayValue("user@example.org")).toBeTruthy();
  expect(view.queryByText("protected")).toBeNull();
});

test("failed remote sign-out drops the local profile and warns the user", async () => {
  const user = userEvent.setup();
  const view = screen(request => Promise.resolve(request.method === "GET"
    ? Response.json({ id: "01939a00-0000-7000-8000-000000000002", email: "staff@example.org",
        full_name: "Test", phone: null, mfa_enabled: false, permissions: [], role_code: "ANALYST", agency: null })
    : new Response(null, { status: 503 })));
  expect(await view.findByText("staff@example.org")).toBeTruthy();
  await user.click(view.getByRole("button", { name: "تسجيل الخروج" }));
  expect(await view.findByText(/تعذر إنهاء الجلسة/)).toBeTruthy();
  expect(view.queryByText("staff@example.org")).toBeNull();
  expect(view.queryByText("protected")).toBeNull();
  expect(view.getByLabelText("البريد الإلكتروني للعمل")).toBeTruthy();
});

const commander = { id: "01939a00-0000-7000-8000-000000000002", email: "staff@example.org",
  full_name: "Test", phone: null, mfa_enabled: false, permissions: [], role_code: "COMMANDER", agency: null };

test("a restricted profile cannot reach protected panels until setup, code dismissal and fresh profile", async () => {
  const user = userEvent.setup();
  const codes = Array.from({ length: 10 }, (_, n) => String(n).padStart(16, "0"));
  let enabled = false;
  const secret = "A".repeat(32);
  const view = screen(request => Promise.resolve(Response.json(request.method === "GET"
    ? { ...commander, mfa_enabled: enabled } : request.url.endsWith("/enroll")
      ? { provisioning_uri: "otpauth://totp/test?secret=" + secret } : { recovery_codes: codes })));
  await view.findByText(commander.email);
  expect(view.queryByText("protected")).toBeNull();
  await user.click(await view.findByRole("button", { name: "إعداد تطبيق المصادقة" }));
  await view.findByText(secret);
  await user.type(view.getByLabelText(/رمز تطبيق المصادقة/), "١٢٣٤٥٦");
  await view.findByText("0000000000000000", undefined, slow);
  expect(view.queryByText(secret)).toBeNull();
  expect(view.queryByText("protected")).toBeNull();
  await user.click(view.getByText("حفظت الرموز"));
  await view.findByText("تحقق من حالة إعداد المصادقة");
  expect(view.queryByText("0000000000000000")).toBeNull();
  expect(view.queryByText("protected")).toBeNull();
  enabled = true;
  await user.click(view.getByText("تحقق من حالة إعداد المصادقة"));
  await view.findByText("protected");
});

test.each([true, false])("challenge requires proof, restart on failed verification, recovery %s", async recovery => {
  const user = userEvent.setup();
  let verified = false;
  const send = vi.fn((request: Request) => {
    if (request.url.endsWith("/login")) return Promise.resolve(Response.json({ challenge_token: "W-test" }));
    if (request.url.endsWith("/verify") && recovery) {
      verified = true;
      return Promise.resolve(Response.json({ client_type: "WEB" }));
    }
    return Promise.resolve(verified ? Response.json({ ...commander, mfa_enabled: true }) : new Response(null, { status: 401 }));
  });
  const view = screen(send);
  await user.type(await view.findByLabelText("البريد الإلكتروني للعمل"), commander.email);
  await user.type(view.getByLabelText("كلمة المرور"), "example");
  await user.click(view.getByText("تسجيل الدخول", { selector: "button" }));
  await view.findByLabelText(/رمز تطبيق المصادقة/);
  expect(send).toHaveBeenCalledTimes(2);
  expect(view.queryByText("protected")).toBeNull();
  if (recovery) await user.click(view.getByText("استخدم رمز استرداد"));
  await user.type(view.getByLabelText(recovery ? "رمز الاسترداد" : /رمز تطبيق المصادقة/), recovery ? "0123456789abcdef" : "123456");
  await user.keyboard("{Enter}");
  if (recovery) await view.findByText("protected");
  else {
    await view.findByLabelText("كلمة المرور", undefined, slow);
    expect(view.queryByText("protected")).toBeNull();
    expect(send).toHaveBeenCalledTimes(3);
  }
});

test("a refused code is sent once and its reason stays above the sign-in form", async () => {
  const user = userEvent.setup();
  const send = vi.fn((request: Request) => Promise.resolve(request.url.endsWith("/login") ? Response.json({ challenge_token: "W-test" }) :
    request.url.endsWith("/verify") ? Response.json({ code: "invalid_token", status: 401, message_key: "errors.invalid_token" },
      { status: 401, headers: { "content-type": "application/problem+json" } }) : new Response(null, { status: 401 })));
  const view = screen(send);
  await user.type(await view.findByLabelText("البريد الإلكتروني للعمل"), commander.email);
  await user.type(view.getByLabelText("كلمة المرور"), "example");
  await user.click(view.getByText("تسجيل الدخول", { selector: "button" }));
  await user.type(await view.findByLabelText(/رمز تطبيق المصادقة/), "123456");
  const { t } = language("ar");
  const reason = await view.findByText(t("codeWrong") + " " + t("mfaRestart"), undefined, slow);
  expect(view.getByRole("alert").contains(reason)).toBe(true);
  expect(await view.findByLabelText("البريد الإلكتروني للعمل", undefined, slow)).toBe(document.activeElement);
  expect(view.getByText(t("codeWrong"))).toBeTruthy();
  expect(view.getByText(t("mfaRestart"))).toBeTruthy();
  expect(view.queryByRole("alert")).toBeNull();
  expect(send.mock.calls.filter(([request]) => request.url.endsWith("/verify"))).toHaveLength(1);
});

test("a protected request reporting enrollment required closes a previously allowed profile", async () => {
  const user = userEvent.setup();
  const client = gateway({ baseUrl: "https://console.example", send: request => Promise.resolve(
    request.url.endsWith("/me") ? Response.json({ ...commander, role_code: "ANALYST" }) :
      Response.json({ code: "mfa_enrollment_required", message_key: "errors.mfa_enrollment_required", status: 403 },
        { status: 403, headers: { "content-type": "application/problem+json" } })) });
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <Account client={client} locale={language("en")}>{() => <button onClick={() => {
      client.GET("/api/v1/me/notifications", { params: { query: { unread_only: false } } }).catch((error: unknown) => { expect(error).toMatchObject({ status: 403 }); });
    }}>protected</button>}</Account>
  </QueryClientProvider>);
  await user.click(await view.findByText("protected"));
  expect(view.queryByText("protected")).toBeNull();
  expect(view.getByText("Set up an authenticator")).toBeTruthy();
});
