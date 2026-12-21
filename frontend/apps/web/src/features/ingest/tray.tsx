import { ArrowLeft, Ban, Pause, Play, RefreshCw, X, UploadCloud } from "lucide-react";
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import type { language } from "@rescuevision/i18n";
import type { Transfers } from "@rescuevision/api";
import { Action } from "@rescuevision/ui";
import { describe, fill } from "../common";
import { size } from "./picker";
import type { Picked } from "./selection";

type Locale = ReturnType<typeof language>;
// A transfer stays with the incident it started in, whatever the person opens next.
export interface Upload {
  id: string; name: string; incident: { name: string; code: string };
  queue: Transfers<Picked>; cancel: () => Promise<void>;
}

function register() {
  let rows: readonly Upload[] = [];
  const listeners = new Set<() => void>();
  function set(next: readonly Upload[]) {
    rows = next;
    listeners.forEach(listener => { listener(); });
  }
  return {
    rows: () => rows,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    add: (upload: Upload) => { set([...rows.filter(row => row.id !== upload.id), upload]); },
    remove: (id: string) => {
      rows.find(row => row.id === id)?.queue.close();
      set(rows.filter(row => row.id !== id));
    },
    clear: () => {
      rows.forEach(row => { row.queue.close(); });
      set([]);
    },
  };
}
export type Uploads = ReturnType<typeof register>;
const Context = createContext<Uploads | null>(null);

export function useUploads() {
  const uploads = useContext(Context);
  if (!uploads) throw new Error("Uploads provider is missing");
  return uploads;
}

// Mounted once for each signed-in person. Signing out stops and forgets every transfer.
export function UploadsProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const [uploads] = useState(register);
  useEffect(() => () => { uploads.clear(); }, [uploads]);
  return <Context value={uploads}>{children}<Tray locale={locale} /></Context>;
}

function Batch({ upload, locale, remove }: { upload: Upload; locale: Locale; remove: () => void }) {
  const { t } = locale;
  const { queue } = upload;
  const view = useSyncExternalStore(queue.subscribe, queue.snapshot);
  const [confirming, confirm] = useState(false);
  const [busy, wait] = useState(false);
  const [failure, fail] = useState<string>();
  const number = (value: number) => value.toLocaleString(locale.locale);
  const { counts } = view;
  const left = counts.waiting + counts.sending;
  const state = view.halted ? "trayHalted" : view.paused ? "trayPaused" : left ? "traySending" : counts.failed ? "trayAttention" : "trayDone";
  const errors = view.items.filter(item => item.state === "failed").slice(0, 25);
  const ended = !left && !counts.failed;
  useEffect(() => {
    if (!left) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); };
  }, [left]);
  function stop() {
    wait(true);
    fail(undefined);
    queue.pause();
    upload.cancel().then(remove, (error: unknown) => {
      fail(describe(locale, error).message);
      wait(false);
    });
  }
  return <article aria-label={upload.name} className="grid min-inline-0 gap-3 border-bs border-border pbs-4">
    <h3 className="wrap-anywhere font-semibold"><bdi>{upload.name}</bdi></h3>
    <p className="wrap-anywhere text-sm text-fg-muted"><bdi>{upload.incident.name}</bdi> · <bdi className="font-mono">{upload.incident.code}</bdi></p>
    <p role="status" className="font-medium">{t(state)}</p>
    <progress aria-label={upload.name} className="block-1.5 inline-full accent-accent" value={view.sent} max={view.bytes || 1} />
    <p className="text-sm tabular-nums">{fill(t("trayBytes"), { sent: size(locale, view.sent), total: size(locale, view.bytes) })}</p>
    {left > 0 && <p className="text-sm tabular-nums">{fill(t("trayLeft"), { count: number(left) })}</p>}
    {counts.failed > 0 && <>
      <p className="text-sm font-medium text-severity-high tabular-nums">{fill(t("trayFailed"), { count: number(counts.failed) })}</p>
      <ul className="grid min-inline-0 gap-2 text-sm">{errors.map(item => <li key={item.id} className="wrap-anywhere border-s-2 border-severity-high ps-3">
        <bdi>{item.value.path}</bdi> · {describe(locale, item.error).message}
      </li>)}</ul>
    </>}
    {failure && <p role="alert">{failure}</p>}
    <div className="flex flex-wrap gap-2">
      {left > 0 && <Action icon={view.paused || view.halted ? Play : Pause} variant="secondary" disabled={busy} label={t(view.paused || view.halted ? "trayResume" : "trayPause")}
        onPress={view.paused || view.halted ? queue.resume : queue.pause} />}
      {counts.failed > 0 && <Action icon={RefreshCw} disabled={busy} label={t("trayRetry")} onPress={queue.retry} />}
      {ended ? <Action icon={X} compact variant="secondary" label={t("trayDismiss")} onPress={remove} /> :
        !confirming ? <Action icon={Ban} destructive variant="secondary" label={t("trayCancel")} onPress={() => { confirm(true); }} /> : <>
          <Action icon={Ban} destructive disabled={busy} label={t(busy ? "loading" : "continueAction")} onPress={stop} />
          <Action icon={ArrowLeft} variant="secondary" disabled={busy} label={t("trayStay")} onPress={() => { confirm(false); }} />
        </>}
    </div>
  </article>;
}

export function Tray({ locale }: { locale: Locale }) {
  const uploads = useUploads();
  const rows = useSyncExternalStore(uploads.subscribe, uploads.rows);
  if (!rows.length) return null;
  return <section id="uploads" tabIndex={-1} aria-label={locale.t("trayTitle")}
    className="grid min-inline-0 gap-4 rounded-xl border border-border bg-glass p-5 shadow-rim backdrop-blur-panel">
    <h2 className="flex items-center gap-3 text-xl font-semibold"><UploadCloud aria-hidden className="block-5 inline-5 text-accent" />{locale.t("trayTitle")}</h2>
    <p className="text-sm text-fg-muted">{locale.t("trayKeep")}</p>
    {rows.map(upload => <Batch key={upload.id} upload={upload} locale={locale} remove={() => { uploads.remove(upload.id); }} />)}
  </section>;
}
