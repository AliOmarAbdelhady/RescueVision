import { CircleAlert, CircleCheck, CircleX, RefreshCw, ShieldCheck } from "lucide-react";
import { useId, useLayoutEffect, useRef, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { codeBits, codeLength, useCode, type CodeAnswer, type CodeState } from "./code";
import { codeArt, codeSweep } from "./code-art";
import { Action } from "./controls";
import { phoneDigits } from "./profile";
import type { Locale } from "./shared";

const cells = Array.from({ length: codeLength }, (_, index) => index);

// The setting in the console and the one of the system both ask for calm.
function watchCalm(changed: () => void) {
  if (typeof matchMedia === "undefined") return () => undefined;
  const system = matchMedia("(prefers-reduced-motion: reduce)");
  const setting = new MutationObserver(changed);
  system.addEventListener("change", changed);
  setting.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
  return () => { system.removeEventListener("change", changed); setting.disconnect(); };
}
function isCalm() {
  return document.documentElement.dataset.motion === "off" || typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}
const quiet = () => undefined;

function Dial() {
  const { ticks, orbit, rim, marks } = codeArt;
  return <svg data-code-dial="" viewBox={codeArt.box} fill="none" stroke="currentColor">
    <circle r={rim} opacity=".4" /><circle r={ticks.r} strokeWidth={ticks.width} strokeDasharray={ticks.dash} opacity=".5" />
    <circle r={orbit.r} strokeDasharray={orbit.dash} opacity=".4" /><path d={marks} strokeWidth="1.5" />
  </svg>;
}

function Sweep() {
  return <svg data-code-sweep="" viewBox={codeArt.box} fill="none" stroke="currentColor">
    {codeSweep.map(step => <g key={step.arc}>
      <path d={step.fan} fill="currentColor" stroke="none" opacity={step.fanOpacity} />
      <path d={step.arc} strokeWidth="3" opacity={step.arcOpacity} />
    </g>)}
    <path d="M0-22V-66" strokeWidth="1.5" /><circle cy={-codeArt.ticks.r} r="3" fill="currentColor" stroke="none" />
  </svg>;
}

function Lens() {
  const { lens } = codeArt;
  return <span data-code-lens=""><svg viewBox="-20 -20 40 40" fill="none" stroke="currentColor">
    <circle data-code-plate="" r={lens.rim} />
    <g data-code-iris=""><circle r={lens.iris} strokeWidth="3" strokeDasharray={lens.dash} /><circle r={lens.pupil} fill="currentColor" stroke="none" /></g>
    <path data-code-tick="" d={codeArt.tick} pathLength={1} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg></span>;
}

// Six drawn boxes over one real field, so paste, autofill, password managers and screen readers meet a normal input.
// `children` are the other ways on from here, drawn under the boxes with what the check is doing.
export function CodeEntry({ label, locale, check, children }: {
  label: string; locale: Locale; check: (code: string) => Promise<CodeAnswer>; children?: (code: CodeState) => ReactNode;
}) {
  const { t } = locale;
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const calm = useSyncExternalStore(watchCalm, isCalm);
  const code = useCode({ check, words: { failed: t("errors.unknown"), incomplete: t("codeIncomplete") } });
  const { phase, slot, shown, text } = code;
  const ring = phase === "checking" || phase === "correct";
  const drawn = phase === "entry" ? code.code.length : shown.length;
  const Sign = phase === "correct" ? CircleCheck : phase === "wrong" || phase === "entry" && shown.length === codeLength ? CircleX : CircleAlert;

  // The field always holds the box the person is on: a full box is selected, so the next digit replaces it.
  function hold() {
    const input = field.current;
    if (!input || document.activeElement !== input) return;
    const { selectionStart, selectionEnd } = input;
    const all = input.value.length > 1 && selectionStart === 0 && selectionEnd === input.value.length;
    const end = Math.min(slot + 1, input.value.length);
    if (!all && (selectionStart !== slot || selectionEnd !== end)) input.setSelectionRange(slot, end);
  }
  useLayoutEffect(hold);
  useLayoutEffect(() => { field.current?.focus({ preventScroll: true }); }, []);

  function keys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = { ArrowLeft: slot - 1, ArrowRight: slot + 1, ArrowUp: 0, Home: 0, ArrowDown: codeLength, End: codeLength }[event.key];
    // The browser reports no change when a digit replaces the same digit.
    const same = event.key.length === 1 && phoneDigits(event.key) === code.code[slot];
    if (target === undefined && !same) return;
    event.preventDefault();
    code.move(target ?? slot + 1);
  }
  function pick(event: PointerEvent<HTMLInputElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width) code.move(Math.floor((event.clientX - box.x) / box.width * codeLength));
  }

  const message = phase === "checking" ? t("codeChecking") : phase === "correct" ? t("codeCorrect") : text;
  return <form data-code={phase} data-calm={calm || undefined} data-locked={code.busy || undefined} noValidate className="grid min-inline-0 justify-items-center text-center"
    onSubmit={event => { event.preventDefault(); code.submit(); }}>
    <label data-code-label="" htmlFor={id} className="text-lg font-semibold wrap-anywhere">{label}</label>
    <div data-code-stage="" dir="ltr">
      <div data-code-shake="">
        <Dial />
        <div data-code-ring="" aria-hidden>
          {cells.map(index => {
            const digit = shown[index] ?? "";
            return <span key={index} data-code-cell=""><span data-code-box="" data-filled={index < drawn || undefined}>
              <span data-code-light="" />
              <b>{digit}</b>
              <i>{codeBits(digit).map((lit, bit) => <span key={bit} data-lit={lit || undefined} />)}</i>
            </span></span>;
          })}
          <Sweep />
        </div>
        <span data-code-cursor="" data-at={slot} data-empty={slot >= code.code.length || undefined} aria-hidden />
        <Lens />
      </div>
      <input id={id} ref={field} value={code.code} type="text" inputMode="numeric" autoComplete="one-time-code" enterKeyHint="done"
        pattern="[0-9]*" aria-invalid={Boolean(text) && phase !== "stopped"} aria-describedby={id + "-hint"} aria-readonly={code.busy}
        onChange={event => { code.change(event.currentTarget.value); }} onKeyDown={keys} onPointerUp={pick} onClick={hold} onSelect={hold} />
    </div>
    <div data-code-words="">
      {/* Always in the page, so each new sentence is read out once. */}
      <p role="status">{!text && message && <span key={message} data-code-word="">{phase === "correct" && <Sign aria-hidden />}{message}</span>}</p>
      <p role="alert">{text && <span key={text} data-code-word=""><Sign aria-hidden />{text}</span>}</p>
      <p id={id + "-hint"} data-code-hint="" data-off={Boolean(message) || undefined} className="text-sm text-fg-muted">{t(code.manual ? "codeHintManual" : "codeHint")}</p>
    </div>
    <div data-code-actions="" className="grid min-inline-0 inline-full gap-2">
      {(code.manual || code.retry) && <Action icon={code.retry ? RefreshCw : ShieldCheck} submit label={t(code.retry ? "retry" : "mfaVerify")} disabled={code.busy} onPress={quiet} />}
      <button type="button" data-code-mode="" disabled={ring || code.busy} onClick={() => { code.toggle(); field.current?.focus({ preventScroll: true }); }}>
        {t(code.manual ? "codeAuto" : "codeManual")}</button>
      {children?.(code)}
    </div>
  </form>;
}
