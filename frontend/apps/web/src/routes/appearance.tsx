import { Action, Bearing, Toggle } from "@rescuevision/ui";
import { useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Globe2, Moon, RotateCcw, Settings2, Sun, X } from "lucide-react";
import type { language } from "@rescuevision/i18n";

const themes = ["dark", "light"] as const;
const controls = [
  ["scenes", "fieldScenes"], ["glass", "fieldGlass"], ["motion", "fieldMotion"], ["compact", "deskCompact"],
] as const;
const defaults = { scenes: true, glass: true, motion: true, compact: false };
type Preferences = typeof defaults;
type Theme = typeof themes[number];
type Locale = ReturnType<typeof language>;

function read(key: string) {
  try {
    return localStorage.getItem("rescuevision." + key);
  } catch {
    return document.documentElement.dataset[key];
  }
}

export function preferredLanguage() {
  const locale = read("locale");
  return locale === "ar" || locale === "en" ? locale : navigator.language;
}

export function remember(key: string, value: string) {
  document.documentElement.dataset[key] = value;
  try {
    localStorage.setItem("rescuevision." + key, value);
    return true;
  } catch {
    // Storage may be blocked. Keep the active document usable.
    return false;
  }
}

export function Appearance({ locale, panel, switchLanguage }: {
  locale: Locale; panel?: RefObject<HTMLDialogElement | null>; switchLanguage?: () => void;
}) {
  const { t } = locale;
  const [theme, choose] = useState<Theme>(() => read("theme") === "light" ? "light" : "dark");
  const [prefs, update] = useState<Preferences>(() => {
    const result = { ...defaults };
    for (const [key] of controls) {
      const value = read(key);
      if (value === "on" || value === "off") result[key] = value === "on";
    }
    return result;
  });
  const [failed, report] = useState(false);
  const own = useRef<HTMLDialogElement>(null);
  const dialog = panel ?? own;
  const heading = useId();

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    for (const [key] of controls) document.documentElement.dataset[key] = prefs[key] ? "on" : "off";
  }, [theme, prefs]);

  function save(next: Preferences, mode: Theme) {
    update(next);
    choose(mode);
    const ok = controls.map(([key]) => remember(key, next[key] ? "on" : "off"));
    report(!remember("theme", mode) || ok.includes(false));
  }

  return <>
    {createPortal(<div key={theme} aria-hidden data-scenery="" />, document.body)}
    <button type="button" aria-label={t("appearanceSettings")} title={t("deskSettings")}
      aria-haspopup="dialog" onClick={() => { dialog.current?.showModal(); }}
      className="grid block-11 inline-11 place-items-center rounded-full">
      <Settings2 aria-hidden className="block-5 inline-5" />
    </button>
    <dialog ref={dialog} aria-labelledby={heading} data-appearance=""
      className="m-auto inline-11/12 max-inline-auth rounded-xl border border-border bg-surface-raised p-5 text-fg shadow-rim sm:p-6">
      <Bearing />
      <div className="flex items-center justify-between gap-3 pbe-4">
        <h2 id={heading} className="text-2xl font-semibold">{t("appearanceSettings")}</h2>
        <button type="button" aria-label={t("closeSettings")} onClick={() => { dialog.current?.close(); }}
          className="grid block-11 inline-11 shrink-0 place-items-center rounded-full border border-border bg-field hover:text-accent">
          <X aria-hidden className="block-5 inline-5" />
        </button>
      </div>
      <fieldset className="grid min-inline-0 grid-cols-2 gap-3">
        <legend className="mbe-2 text-sm font-medium text-fg-muted">{t("deskPreview")}</legend>
        {themes.map(value => {
          const Icon = value === "dark" ? Moon : Sun;
          return <label key={value} data-preview={value} className="grid min-inline-0 cursor-pointer gap-3 overflow-hidden rounded-lg border border-border bg-field">
            <span aria-hidden className="block-16" />
            <span className="flex flex-wrap items-center gap-2 px-3 pbe-3 text-sm font-medium">
              <Icon aria-hidden className="block-4 inline-4 text-accent" />
              {t(value === "dark" ? "darkMode" : "lightMode")}
              <input type="radio" name="appearance" value={value} checked={theme === value} onChange={() => { save(prefs, value); }}
                className="ms-auto block-4 inline-4 cursor-pointer accent-accent" />
            </span>
          </label>;
        })}
      </fieldset>
      {switchLanguage && <div className="mbs-4 flex flex-wrap items-center justify-between gap-2 border-be border-border pbe-4 text-sm font-medium">
        <span>{t("deskLanguage")} · {t("deskRegional")}</span>
        <Action variant="secondary" icon={Globe2} label={t("language")} onPress={switchLanguage} />
      </div>}
      <fieldset className="mbs-4 grid gap-1">
        <legend className="mbe-2 text-sm font-medium text-fg-muted">{t("deskExperience")}</legend>
        {controls.map(([key, label]) => <Toggle key={key} label={t(label)} checked={prefs[key]}
          onChange={on => { save({ ...prefs, [key]: on }, theme); }} />)}
      </fieldset>
      <p className="my-3 text-sm text-fg-muted">{t("fieldSystemPreference")}</p>
      {failed && <p role="alert">{t("appearanceSaveFailed")}</p>}
      <Action label={t("deskReset")} icon={RotateCcw} variant="secondary" onPress={() => { save(defaults, "dark"); }} />
    </dialog>
  </>;
}
