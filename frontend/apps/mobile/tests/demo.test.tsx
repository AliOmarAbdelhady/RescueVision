import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { language } from "@rescuevision/i18n";
import { ApiError, demoSession } from "@rescuevision/api";
import { DemoCrew } from "../src/features/auth/demo";

jest.mock("../src/features/services", () => ({ apiRoot: "https://site.example/demo" }));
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
