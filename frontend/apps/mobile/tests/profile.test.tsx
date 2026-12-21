import { cleanup, fireEvent, render } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { ProfileEditor } from "../src/features/profile";

const mockPhotos = new Map<string, string>();
jest.mock("../src/features/profile/photo", () => ({
  readPhoto: (actor: string) => Promise.resolve(mockPhotos.get(actor) ?? null),
  choosePhoto: (actor: string) => { mockPhotos.set(actor, "data:image/png;base64,AQ=="); return Promise.resolve(true); },
  clearProfilePhoto: (actor: string) => { mockPhotos.delete(actor); return Promise.resolve(); },
}));

const locale = language("ar");
const { t } = locale;
const cache = new QueryClient();
const person: Profile = {
  id: "01939a00-0000-7000-8000-000000000002", full_name: "Mona Adel", phone: null, mfa_enabled: true,
  permissions: [], role_code: "ANALYST", agency: null, email: "staff@example.org",
};
afterEach(async () => {
  await cleanup();
  cache.clear();
  mockPhotos.clear();
});

async function setup(user = person) {
  const changes: Request[] = [];
  const complete = jest.fn();
  const client = gateway({ baseUrl: "https://api.example", send: request => {
    changes.push(request);
    return Promise.resolve(Response.json({ me: { ...person, phone: "+20123" }, signed_out: false }));
  } });
  const view = await render(<QueryClientProvider client={cache}>
    <ProfileEditor user={user} locale={locale} session={{ client }} complete={complete} />
  </QueryClientProvider>);
  return { view, changes, complete };
}

test("unrecognized staff roles get an Arabic fallback", async () => {
  const { view } = await setup({ ...person, role_code: "NEW_ROLE" });
  expect(view.getByText(t("UNKNOWN"))).toBeTruthy();
  expect(view.queryByText("NEW_ROLE")).toBeNull();
});

test("a localized phone is validated, then saved through the staff session", async () => {
  const { view, changes, complete } = await setup();
  const phone = view.getByLabelText(t("phone"));
  await fireEvent.changeText(phone, "+");
  await fireEvent.press(view.getByRole("button", { name: t("save") }));
  await view.findByText(t("invalidField"));
  expect(changes).toHaveLength(0);
  await fireEvent.changeText(phone, "+٢٠١٢٣");
  await fireEvent.press(view.getByRole("button", { name: t("save") }));
  await view.findByText(t("done"));
  expect(changes).toHaveLength(1);
  expect(await changes[0]?.json()).toEqual({ full_name: person.full_name, phone: "+20123" });
  expect(complete).toHaveBeenCalledWith({ ...person, phone: "+20123" });
});

test("a personal photo can be added or removed without an API call", async () => {
  mockPhotos.set("other", "other");
  const { view, changes } = await setup();
  await fireEvent.press(await view.findByRole("button", { name: t("profileChoose"), disabled: false }));
  await view.findByText(t("profileSavedPhoto"));
  expect(mockPhotos.has(person.id)).toBe(true);
  await fireEvent.press(view.getByRole("button", { name: t("profileRemove") }));
  await view.findByText(t("profileRemovedPhoto"));
  expect([...mockPhotos.keys()]).toEqual(["other"]);
  expect(changes).toHaveLength(0);
});
