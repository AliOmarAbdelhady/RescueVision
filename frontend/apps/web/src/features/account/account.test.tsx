// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { gateway } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test, vi } from "vitest";
import { Account } from "./account";

afterEach(cleanup);

function screen(send: (request: Request) => Promise<Response>) {
  const client = gateway({ baseUrl: "https://console.example", send });
  return render(<QueryClientProvider client={new QueryClient()}>
    <Account client={client} locale={language("ar")} />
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
  const view = screen(() => Promise.resolve(new Response(null, { status: 403 })));
  expect(view.getByRole("status")).toBeTruthy();
  expect(await view.findByRole("alert")).toBeTruthy();
  expect(view.queryByRole("textbox")).toBeNull();
});

test("failed remote sign-out drops the local profile and warns the user", async () => {
  const user = userEvent.setup();
  const view = screen(request => Promise.resolve(request.method === "GET"
    ? Response.json({ id: "01939a00-0000-7000-8000-000000000002", email: "staff@example.org",
        full_name: "Test", phone: null, mfa_enabled: false, permissions: [], role_code: "ANALYST", agency: null })
    : new Response(null, { status: 503 })));
  await user.click(await view.findByRole("button", { name: "تسجيل الخروج" }));
  expect(await view.findByText(/تعذر إنهاء الجلسة/)).toBeTruthy();
  expect(view.queryByText("staff@example.org")).toBeNull();
  expect(view.getByLabelText("البريد الإلكتروني للعمل")).toBeTruthy();
});
