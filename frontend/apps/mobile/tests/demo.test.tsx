import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { language } from "@rescuevision/i18n";
import { ApiError, demoSession, type CitizenSession } from "@rescuevision/api";
import { Citizen } from "../src/features/auth/citizen";
import { DemoCrew } from "../src/features/auth/demo";

jest.mock("../src/features/services", () => ({ apiRoot: "https://site.example/demo", demoBuild: true }));
jest.mock("@rescuevision/api", () => ({ ...jest.requireActual<object>("@rescuevision/api"), demoSession: jest.fn() }));
const open = jest.mocked(demoSession);
const { t } = language("en");

test("one tap opens a demo session, a citizen goes to citizen services", async () => {
  open.mockResolvedValueOnce({ access_token: "a" });
  const enter = jest.fn(() => Promise.resolve());
  const citizen = jest.fn();
  const view = await render(<DemoCrew locale={language("en")} enter={enter} citizen={citizen} />);
  await fireEvent.press(view.getByText(t("demo.ambulance")));
  await waitFor(() => { expect(enter).toHaveBeenCalledWith({ access_token: "a" }); });
  expect(open).toHaveBeenCalledWith("https://site.example/demo", "ambulance", "MOBILE");
  await fireEvent.press(view.getByText(t("demo.citizen")));
  expect(citizen).toHaveBeenCalledTimes(1);
});

test("a refused demo session is shown", async () => {
  open.mockRejectedValueOnce(new ApiError(0));
  const view = await render(<DemoCrew locale={language("ar")} enter={jest.fn()} />);
  await fireEvent.press(view.getByText(language("ar").t("demo.rescue")));
  await view.findByText(language("ar").t("errors.unknown"));
});

test.each(["en", "ar"] as const)("a demo citizen keeps the language on the screen (%s)", async tag => {
  open.mockResolvedValueOnce({ access_token: "c" });
  const profile = { preferred_language: "ar", phone_verified_at: "2026-12-22T10:00:00Z" } as const;
  const session: CitizenSession = {
    adopt: () => Promise.resolve(profile), restore: () => Promise.resolve(null), profile: () => Promise.resolve(profile),
    request: jest.fn(), requests: jest.fn(), logout: jest.fn(), expiresAt: () => undefined,
    preference: preferred_language => Promise.resolve({ ...profile, preferred_language }),
  };
  const shown = language(tag);
  const view = await render(<Citizen session={session} locale={shown} leave={jest.fn()} />);
  await fireEvent.press(await view.findByText(shown.t("demoCitizenStart")));
  await view.findByText(shown.t("citizenProfile"));
});
