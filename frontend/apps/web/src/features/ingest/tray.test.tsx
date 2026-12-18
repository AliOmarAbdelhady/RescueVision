// @vitest-environment jsdom
import { act, cleanup, createEvent, fireEvent, render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { ApiError, transfers } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { LeftOut, Picker, size } from "./picker";
import type { Picked } from "./selection";
import { UploadsProvider, useUploads, type Uploads } from "./tray";

afterEach(cleanup);
const photo = (name: string) => new File([new Uint8Array(1024)], name, { type: "image/jpeg" });

function setup(code = "en") {
  const locale = language(code);
  let uploads: Uploads | undefined;
  function Probe() { uploads = useUploads(); return null; }
  const view = render(<UploadsProvider locale={locale}><Probe /></UploadsProvider>);
  if (!uploads) throw new Error("missing");
  return { view, uploads, t: locale.t, locale, user: userEvent.setup() };
}
function batch(send: (value: Picked, signal: AbortSignal, ack: (bytes: number) => void) => Promise<void>, cancel = vi.fn(() => Promise.resolve())) {
  const queue = transfers<Picked>(send);
  return { queue, cancel, upload: { id: "b1", name: "طلعة الصباح", incident: { name: "Giza flood", code: "INC-1" }, queue, cancel } };
}
const entry = (name: string) => ({ id: name, value: { path: "flight/" + name, file: photo(name) }, size: 1024 });

test.each(["en", "ar"])("the tray pauses, resumes and cancels by keyboard only after a second step (%s)", async code => {
  const { view, uploads, t, user, locale } = setup(code);
  let ack: ((bytes: number) => void) | undefined;
  const send = vi.fn((_: Picked, __: AbortSignal, report: (bytes: number) => void) => { ack = report; return new Promise<void>(() => undefined); });
  const { queue, cancel, upload } = batch(send);
  expect(view.queryByRole("region")).toBeNull();
  act(() => { uploads.add(upload); queue.add([entry("a.jpg")]); });
  const row = within(view.getByRole("article", { name: upload.name }));
  expect(row.getByText("INC-1")).toBeTruthy();
  act(() => { ack?.(512); });
  expect(row.getByRole("progressbar").getAttribute("value")).toBe("512");
  expect(row.getByText(t("trayBytes").replace("{sent}", size(locale, 512)).replace("{total}", size(locale, 1024)))).toBeTruthy();
  await user.tab();
  await user.keyboard("{Enter}");
  expect(row.getByRole("status").textContent).toBe(t("trayPaused"));
  await user.click(row.getByRole("button", { name: t("trayResume") }));
  expect(send).toHaveBeenCalledTimes(2);
  await user.click(row.getByRole("button", { name: t("trayCancel") }));
  expect(cancel).not.toHaveBeenCalled();
  await user.click(row.getByRole("button", { name: t("continueAction") }));
  expect(cancel).toHaveBeenCalledOnce();
  expect(view.queryByRole("article")).toBeNull();
});

test("failed files are named and only they are sent again", async () => {
  const { view, uploads, t, user } = setup();
  let broken = true;
  const send = vi.fn((value: Picked) => value.path.endsWith("bad.jpg") && broken ? Promise.reject(new ApiError(422)) : Promise.resolve());
  const { queue, upload } = batch(send);
  await act(() => { uploads.add(upload); queue.add([entry("good.jpg"), entry("bad.jpg")]); return Promise.resolve(); });
  expect(await view.findByText("flight/bad.jpg")).toBeTruthy();
  expect(view.getByRole("status").textContent).toBe(t("trayAttention"));
  broken = false;
  await user.click(view.getByRole("button", { name: t("trayRetry") }));
  expect((await view.findByText(t("trayDone")))).toBeTruthy();
  expect(send).toHaveBeenCalledTimes(3);
  await user.click(view.getByRole("button", { name: t("trayDismiss") }));
  expect(view.queryByRole("region")).toBeNull();
});

test("lost access is named and a refused cancellation stays on screen", async () => {
  const { view, uploads, t, user } = setup();
  const { queue, upload } = batch(() => Promise.reject(new ApiError(404)), vi.fn(() => Promise.reject(new ApiError(503))));
  await act(() => { uploads.add(upload); queue.add([entry("a.jpg")]); return Promise.resolve(); });
  expect(await view.findByText(t("trayHalted"))).toBeTruthy();
  await user.click(view.getByRole("button", { name: t("trayCancel") }));
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await view.findByRole("alert")).toBeTruthy();
  expect(view.getByRole("article")).toBeTruthy();
});

test("leaving warns only while files are still moving, and sign-out stops them", async () => {
  const { view, uploads } = setup();
  let signal: AbortSignal | undefined;
  let finish: (() => void) | undefined;
  const { queue, upload } = batch((_, aborted) => { signal = aborted; return new Promise(resolve => { finish = resolve; }); });
  act(() => { uploads.add(upload); queue.add([entry("a.jpg")]); });
  const leave = () => { const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; };
  expect(leave()).toBe(true);
  await act(() => { finish?.(); return Promise.resolve(); });
  expect(leave()).toBe(false);
  act(() => { queue.add([entry("b.jpg")]); });
  view.unmount();
  expect(signal?.aborted).toBe(true);
  expect(uploads.rows()).toEqual([]);
});

test.each(["en", "ar"])("files and folders can be chosen without dragging (%s)", async code => {
  const locale = language(code);
  const { t } = locale;
  const choose = vi.fn();
  const user = userEvent.setup();
  const view = render(<Picker locale={locale} choose={choose} />);
  const folder = view.getByLabelText(t("ingestFolder"));
  expect(folder.hasAttribute("webkitdirectory")).toBe(true);
  const files = view.getByLabelText(t("ingestFiles"));
  expect(files.hasAttribute("webkitdirectory")).toBe(false);
  await user.upload(files, [photo("a.jpg"), photo(".hidden")]);
  expect(choose).toHaveBeenCalledWith({ files: [{ path: "a.jpg", file: expect.any(File) as File }], skipped: [{ path: ".hidden", reason: "hidden" }] });
  view.rerender(<LeftOut locale={locale} skipped={[{ path: ".hidden", reason: "hidden" }]} />);
  await user.click(view.getByRole("button"));
  expect(view.getByRole("listitem").textContent).toContain(t("skip_hidden"));
});

test("a dropped folder is read and a disabled picker ignores drops", async () => {
  const locale = language("en");
  const choose = vi.fn();
  const entry = { isFile: true, isDirectory: false, fullPath: "/f/a.jpg", name: "a.jpg", file: (ok: (file: File) => void) => { ok(photo("a.jpg")); } };
  const dataTransfer = { items: [{ kind: "file", webkitGetAsEntry: () => entry }] };
  const view = render(<Picker locale={locale} choose={choose} />);
  const target = view.getByText(locale.t("ingestDrop"));
  const event = createEvent.drop(target, { dataTransfer });
  fireEvent(target, event);
  expect(event.defaultPrevented).toBe(true);
  await vi.waitFor(() => { expect(choose).toHaveBeenCalledOnce(); });
  await act(() => Promise.resolve());
  view.rerender(<Picker disabled locale={locale} choose={choose} />);
  fireEvent.drop(view.getByText(locale.t("ingestDrop")), { dataTransfer });
  await act(() => Promise.resolve());
  expect(choose).toHaveBeenCalledOnce();
});
