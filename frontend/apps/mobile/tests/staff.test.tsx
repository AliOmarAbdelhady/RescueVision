import { fireEvent, render } from "@testing-library/react-native";
import { language } from "@rescuevision/i18n";
import { ApiError, gateway, type StaffSession } from "@rescuevision/api";
import { Staff } from "../src/features/auth/staff";

test("an Arabic staff login keeps the form on rejection", async () => {
  const session: StaffSession = {
    adopt: jest.fn(), registered: () => false, setDevice: jest.fn(), queueActor: () => undefined,
    restore: () => Promise.resolve(null),
    refreshProfile: () => Promise.resolve(null),
    logout: () => Promise.resolve(),
    login: jest.fn(), begin: jest.fn(() => Promise.reject(new ApiError(401, "invalid_credentials"))),
    client: gateway({ baseUrl: "https://api.example", send: () => Promise.reject(new ApiError(0)) }),
  };
  const view = await render(<Staff session={session} locale={language("ar")} />);
  await fireEvent.changeText(await view.findByLabelText("البريد الإلكتروني للعمل"), "a@example.org");
  await fireEvent.changeText(view.getByLabelText("كلمة المرور"), "demo password");
  await fireEvent.press(view.getByRole("button", { name: "تسجيل الدخول" }));
  expect(await view.findByText("البريد الإلكتروني أو كلمة المرور غير صحيحة")).toBeTruthy();
  expect(view.getByDisplayValue("a@example.org")).toBeTruthy();
  expect(session.begin).toHaveBeenCalledTimes(1);
});
