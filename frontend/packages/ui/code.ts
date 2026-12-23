import { useEffect, useRef, useState } from "react";
import { phoneDigits } from "./profile";

// The six-digit code entry without its drawing: what the boxes hold, when a code is sent and what follows.
// code-entry.tsx (web) and native-code.tsx (field app) draw it with the same states and the same times.

export const codeLength = 6;
export type CodePhase = "entry" | "checking" | "correct" | "wrong" | "stopped";

// What the server said. `next` leaves this screen; without it the person can try again here.
// `leave` prepares the old page for its way out and brings `next` forward by `depart`: a phone needs a moment to build
// the new page, and the green lens stays until it is there.
// `stopped` is every answer that says nothing about the code: no connection, too many requests, a closed account.
export type CodeAnswer =
  | { kind: "correct"; next: () => void; leave?: () => void }
  | { kind: "wrong"; text: string; next?: () => void }
  | { kind: "stopped"; text: string; next?: () => void; wait?: number };

// Milliseconds. `land` lets the last digit be seen in its box before the boxes move; the request is already on its
// way. `cycle` is one short turn of the ring, so a very fast answer does not flash. It is a minimum
// for the whole check, not a wait after it. `leave` is long enough to read one sentence before the page changes.
export const codeTiming = { land: 110, cycle: 720, correct: 620, depart: 200, wrong: 1500, leave: 2400, stop: 1600 };

// Paste brings spaces, dashes or a whole message. Six digits in a row, however they are grouped, are the code.
function wholeCode(text: string) {
  return /(?<!\d)\d(?:[\s-]?\d){5}(?!\d)/.exec(text)?.[0].replace(/\D/g, "");
}

// The new text of the one real field, read as an edit at a box. A digit typed on a full box replaces it.
export function editCode(before: string, text: string, slot: number) {
  const after = phoneDigits(text);
  let head = 0;
  const reach = after.length > before.length ? Math.min(slot, before.length) : before.length;
  while (head < reach && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < Math.min(before.length, after.length) - head && before.at(-1 - tail) === after.at(-1 - tail)) tail++;
  const added = after.slice(head, after.length - tail);
  const whole = wholeCode(added);
  if (whole) return { code: whole, slot: codeLength - 1 };
  const digits = added.replace(/\D/g, "").slice(0, codeLength - head);
  const gone = before.length - tail - head;
  const code = before.slice(0, head) + digits + before.slice(head + Math.max(gone, digits.length));
  return { code, slot: Math.min(digits ? head + digits.length : Math.min(head, slot), codeLength - 1) };
}

// A digit in the ring is drawn as its four binary bits, the highest first: 5 is off, on, off, on.
export function codeBits(digit: string) {
  return [8, 4, 2, 1].map(bit => digit !== "" && (Number(digit) & bit) !== 0);
}

interface View { code: string; slot: number; phase: CodePhase; shown: string; text?: string; sending?: boolean; resting?: boolean; leaving?: boolean }
const blank: View = { code: "", slot: 0, phase: "entry", shown: "" };

// Remembered while the app is open, so somebody who turned the automatic check off does not do it again after each try.
let byHand = false;

export function useCode({ check, hidden = false, words }: {
  check: (code: string) => Promise<CodeAnswer>; hidden?: boolean; words: { failed: string; incomplete: string };
}) {
  const [view, show] = useState(blank);
  const [manual, choose] = useState(byHand);
  // Two events can arrive before the next render, so the newest state is also kept here.
  const now = useRef(blank);
  const open = useRef(false);
  const turn = useRef(0);
  const refused = useRef(new Map<string, CodeAnswer>());
  const away = useRef(hidden);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const waiting = useRef<() => void>(undefined);

  function put(next: View) { now.current = next; show(next); }
  function flush() {
    clearTimeout(timer.current);
    const run = waiting.current;
    waiting.current = undefined;
    run?.();
  }
  function later(delay: number, run: () => void) {
    clearTimeout(timer.current);
    waiting.current = run;
    if (away.current) flush();
    else timer.current = setTimeout(flush, delay);
  }
  function drop() { clearTimeout(timer.current); waiting.current = undefined; }

  // Nobody watches a hidden screen: finish what the motion was holding back.
  useEffect(() => {
    away.current = hidden;
    if (hidden) flush();
  }, [hidden]);
  // Leaving at any moment ends the turn. A late answer finds nobody and changes nothing.
  useEffect(() => () => { turn.current++; drop(); }, []);

  function settle(answer: CodeAnswer, code: string) {
    now.current = { ...now.current, sending: false };
    if (answer.kind === "correct") {
      put({ ...now.current, phase: "correct", text: undefined });
      answer.leave?.();
      later(codeTiming.correct - (answer.leave ? codeTiming.depart : 0), answer.next);
      return;
    }
    if (answer.next) {
      // The code is of no more use, so the field drops it. The boxes still show what was typed.
      put({ ...blank, phase: answer.kind, shown: code, text: answer.text, leaving: true });
      later(answer.kind === "wrong" ? codeTiming.leave : codeTiming.stop, answer.next);
      return;
    }
    open.current = false;
    if (answer.kind === "wrong") {
      refused.current.set(code, answer);
      // The field is ready for the next try at once. The boxes keep showing the refused code for a moment.
      put({ ...blank, phase: "wrong", shown: code, text: answer.text });
      later(codeTiming.wrong, () => { put({ ...now.current, phase: "entry" }); });
      return;
    }
    const wait = answer.wait ?? 0;
    put({ ...now.current, phase: "stopped", text: answer.text, resting: wait > 0 });
    if (wait > 0) later(wait, () => { put({ ...now.current, resting: false }); });
  }

  async function send(code: string) {
    if (open.current) return;
    drop();
    const known = refused.current.get(code);
    // The server already refused this code here. Asking again would only use up another try.
    if (known) { settle(known, code); return; }
    open.current = true;
    const mine = ++turn.current;
    const began = Date.now();
    put({ ...now.current, phase: "entry", sending: true, shown: code, text: undefined, resting: false });
    later(codeTiming.land, () => { put({ ...now.current, phase: "checking" }); });
    const answer = await check(code).catch((): CodeAnswer => ({ kind: "stopped", text: words.failed }));
    if (mine !== turn.current) return;
    flush();
    later(Math.max(0, codeTiming.cycle - (Date.now() - began)), () => { settle(answer, code); });
  }

  // Only a change made by the person starts the check, never a render, and one check runs at a time.
  function change(text: string) {
    if (open.current) return;
    const { code, slot } = editCode(now.current.code, text, now.current.slot);
    if (code === now.current.code && slot === now.current.slot) return;
    // The server asked for a pause: the digits can be changed, but nothing is sent before it ends.
    if (now.current.resting) { put({ ...now.current, code, slot, shown: code }); return; }
    drop();
    put({ code, slot, phase: "entry", shown: code });
    if (code.length === codeLength && !manual) void send(code);
  }
  function submit() {
    if (now.current.resting) return;
    if (now.current.code.length === codeLength) void send(now.current.code);
    else if (!open.current) put({ ...now.current, text: words.incomplete });
  }
  function toggle(next = !manual) {
    byHand = next;
    choose(next);
    if (!next && now.current.phase === "entry" && now.current.code.length === codeLength) void send(now.current.code);
  }
  function move(slot: number) {
    if (open.current) return;
    const { code } = now.current;
    const next = Math.max(0, Math.min(slot, code.length, codeLength - 1));
    if (next !== now.current.slot) put({ ...now.current, slot: next });
  }

  // The person does not want to wait for the message to finish.
  function skip() { if (now.current.leaving) flush(); }

  const { phase, code, shown, slot, text, resting } = view;
  const busy = Boolean(view.sending) || phase === "checking" || phase === "correct" || Boolean(view.leaving);
  return { phase, code, shown, slot, text, busy, manual, leaving: Boolean(view.leaving), retry: phase === "stopped" && !busy && !resting, change, move, submit, skip, toggle };
}
export type CodeState = ReturnType<typeof useCode>;
