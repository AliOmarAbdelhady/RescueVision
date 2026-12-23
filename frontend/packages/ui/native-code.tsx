import { CircleAlert, CircleCheck, CircleX, RefreshCw, ShieldCheck } from "lucide-react-native";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { AccessibilityInfo, I18nManager, Keyboard, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useNativeVariable } from "react-native-css/native";
import Svg, { Circle, G, Path } from "react-native-svg";
import { codeBits, codeLength, useCode, type CodeAnswer, type CodePhase, type CodeState } from "./code";
import { codeArt, codeSweep } from "./code-art";
import { Action } from "./native";
import { SkeletonPreferences, type MotionProps } from "./native-skeleton";
import { phoneDigits } from "./profile";
import type { Locale } from "./shared";

// The boxes of code-entry.tsx on a phone, with the same states and times as code.css. Each state is a set of
// classes on the same views, so every change starts from what is on the screen, on the UI thread.
function Moment({ moment, leave, className, children }: MotionProps & { children?: ReactNode }) {
  const { Motion, reduced } = useContext(SkeletonPreferences);
  return Motion ? <Motion moment={reduced ? undefined : moment} leave={leave && reduced ? "fade" : leave} className={className}>{children}</Motion> :
    <View className={className}>{children}</View>;
}

// The two pages around a right code: the first goes forward through the lens and the second is behind it. The first
// stays until the second is built, so there is never an empty screen between them.
// Without a code a page is simply there. Give each page its own key.
export function Passage({ from, to, className = "flex-1", children }: { from?: boolean; to?: boolean; className?: string; children: ReactNode }) {
  return <Moment moment={to ? "open" : undefined} leave={from ? "through" : undefined} className={className}>{children}</Moment>;
}

// The page around the boxes. On a short phone, or with large text, the keyboard covers the sentence under them: the
// page then moves up just enough to show it. Android needs room below for that; iOS makes its own.
type Part = ComponentRef<typeof View>;
const Page = createContext<{ raised: boolean; reveal?: (target: Part) => void }>({ raised: false });
export function CodePage({ children }: { children: ReactNode }) {
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  const [raised, raise] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => { raise(true); });
    const gone = Keyboard.addListener("keyboardDidHide", () => { raise(false); });
    return () => { shown.remove(); gone.remove(); };
  }, []);
  const reveal = useCallback((target: Part) => {
    target.measureInWindow((_x, y, _width, height) => {
      const covered = y + height - (Keyboard.metrics()?.screenY ?? Infinity);
      if (covered > 0) page.current?.scrollTo({ y: offset.current + covered, animated: true });
    });
  }, []);
  const value = useMemo(() => ({ raised, reveal }), [raised, reveal]);
  return <Page value={value}>
    <ScrollView ref={page} automaticallyAdjustKeyboardInsets contentContainerClassName="px-5" keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16} onScroll={event => { offset.current = event.nativeEvent.contentOffset.y; }}>
      {children}
      {Platform.OS === "android" && raised && <View className="block-32" />}
    </ScrollView>
  </Page>;
}

type Pose = "row" | "ring" | "shut" | "back";
const poses: Record<CodePhase, Pose> = { entry: "row", checking: "ring", correct: "shut", wrong: "back", stopped: "back" };

// The wave starts at the last digit, which is the cause, and runs back to the first.
const late = ["delay-100", "delay-80", "delay-60", "delay-40", "delay-20", "delay-0"];
const turn = ["delay-270", "delay-315", "delay-360", "delay-405", "delay-450", "delay-495"];
const inward = ["translate-x-5/2", "translate-x-3/2", "translate-x-1/2", "-translate-x-1/2", "-translate-x-3/2", "-translate-x-5/2"];
const blades = [
  "-translate-x-6 translate-y-10.5 -rotate-120 scale-50", "-translate-x-12 translate-y-0 -rotate-60 scale-50",
  "-translate-x-6 -translate-y-10.5 rotate-0 scale-50", "translate-x-6 -translate-y-10.5 rotate-60 scale-50",
  "translate-x-12 translate-y-0 rotate-120 scale-50", "translate-x-6 translate-y-10.5 rotate-180 scale-50",
];
const closed = [
  "-translate-x-2 translate-y-3.5 -rotate-120 scale-30", "-translate-x-4 translate-y-0 -rotate-60 scale-30",
  "-translate-x-2 -translate-y-3.5 rotate-0 scale-30", "translate-x-2 -translate-y-3.5 rotate-60 scale-30",
  "translate-x-4 translate-y-0 rotate-120 scale-30", "translate-x-2 translate-y-3.5 rotate-180 scale-30",
];
const cursor = ["translate-x-0", "translate-x-1/1", "translate-x-2/1", "translate-x-3/1", "translate-x-4/1", "translate-x-5/1"];
const flat = "translate-x-0 translate-y-0 rotate-0 scale-100";

const ring: Record<Pose, string> = {
  row: "rotate-0 duration-400 ease-in-out", back: "rotate-0 duration-400 ease-in-out",
  ring: "rotate-360 duration-14000 ease-linear", shut: "rotate-360 duration-400 ease-out",
};

function usePaint(name: string) {
  const value = useNativeVariable(name);
  return typeof value === "string" ? value : undefined;
}

function Dial({ pose }: { pose: Pose }) {
  const accent = usePaint("--rs-accent");
  const right = usePaint("--rs-status-ok");
  const { ticks, orbit, rim, marks } = codeArt;
  return <View className={"absolute inset-0 items-center justify-center transition-all duration-540 ease-out " +
    (pose === "ring" ? "rotate-0 scale-100 opacity-100" : pose === "shut" ? "rotate-0 scale-110 opacity-70" : "-rotate-24 scale-85 opacity-0")}>
    <View className="block-36 inline-36">
      <Svg viewBox={codeArt.box} width="100%" height="100%" fill="none" stroke={pose === "shut" ? right : accent}>
        <Circle r={rim} opacity={0.4} /><Circle r={ticks.r} strokeWidth={ticks.width} strokeDasharray={ticks.dash} opacity={0.5} />
        <Circle r={orbit.r} strokeDasharray={orbit.dash} opacity={0.4} /><Path d={marks} strokeWidth={1.5} />
      </Svg>
    </View>
  </View>;
}

function Sweep({ on }: { on: boolean }) {
  const gold = usePaint("--rs-gold");
  return <View className={"absolute inset-0 items-center justify-center transition-opacity duration-270 " + (on ? "opacity-100 delay-130" : "opacity-0")}>
    <View className="block-36 inline-36 animate-ping">
      <Svg viewBox={codeArt.box} width="100%" height="100%" fill="none" stroke={gold}>
        {codeSweep.map(step => <G key={step.arc}>
          <Path d={step.fan} fill={gold} stroke="none" opacity={step.lightOpacity} />
          <Path d={step.arc} strokeWidth={3} opacity={step.arcOpacity} />
        </G>)}
        <Path d="M0-22V-66" strokeWidth={1.5} /><Circle cy={-codeArt.ticks.r} r={3} fill={gold} stroke="none" />
      </Svg>
    </View>
  </View>;
}

function Lens({ pose }: { pose: Pose }) {
  const accent = usePaint("--rs-accent");
  const plate = usePaint("--rs-surface-raised");
  const right = usePaint("--rs-status-ok");
  const ink = usePaint("--rs-surface");
  const { lens } = codeArt;
  const shut = pose === "shut";
  return <View className={"absolute inset-0 items-center justify-center transition-all ease-out " +
    (shut ? "scale-150 opacity-100 duration-400" : pose === "ring" ? "scale-100 opacity-100 duration-270" : "scale-70 opacity-0 duration-270")}>
    <View className="block-10 inline-10">
      <Svg viewBox="-20 -20 40 40" width="100%" height="100%" fill="none" stroke={accent}>
        <Circle r={lens.rim} fill={plate} />
        <Circle r={lens.iris} strokeWidth={3} strokeDasharray={lens.dash} /><Circle r={lens.pupil} fill={accent} stroke="none" />
      </Svg>
      <View className={"absolute inset-0 transition-all duration-270 ease-out " + (shut ? "scale-100 opacity-100" : "scale-50 opacity-0")}>
        <Svg viewBox="-20 -20 40 40" width="100%" height="100%" fill="none">
          <Circle r={lens.rim} fill={right} />
          <Path d={codeArt.tick} stroke={ink} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </View>
      {shut && <Moment moment="wave" className="absolute inset-0 rounded-full border-2 border-status-ok opacity-0" />}
    </View>
  </View>;
}

function Box({ index, digit, filled, pose, phase, reduced }: {
  index: number; digit: string; filled: boolean; pose: Pose; phase: CodePhase; reduced: boolean;
}) {
  const away = pose === "ring" || pose === "shut";
  const speed = pose === "ring" || pose === "row" ? "duration-460 " + (late[index] ?? "") : pose === "shut" ? "duration-320" : "duration-400";
  const place = pose === "ring" ? blades[index] : pose === "shut" ? closed[index] : flat;
  const paint = phase === "wrong" ? "border-dashed border-severity-critical bg-severity-critical/15" :
    phase === "correct" ? reduced ? "border-status-ok bg-status-ok/15" : "border-status-ok bg-surface-raised" :
      away ? "border-accent bg-surface-raised" : phase === "checking" ? "border-accent bg-accent/15" : filled ? "border-accent/70 bg-field" : "border-field-edge/70 bg-field";
  const wait = pose === "ring" ? turn[index] ?? "" : "delay-0";
  return <View className={["flex-1 px-1 transition-transform ease-in-out", speed, away ? inward[index] : "translate-x-0"].join(" ")}>
    <View className={["flex-1 transition-all ease-in-out", speed, place, pose === "shut" ? "opacity-0" : "opacity-100"].join(" ")}>
      <View className={"flex-1 items-center justify-center rounded-lg border-2 transition-colors duration-270 " + paint}>
        <View className={["absolute inset-0 items-center justify-center transition-all ease-out duration-200", wait,
          filled && !away ? "translate-y-0 opacity-100" : away ? "translate-y-0 opacity-0" : "translate-y-3 opacity-0"].join(" ")}>
          <Text allowFontScaling={false} className={phase === "wrong" ? "font-mono text-3xl font-medium text-severity-critical" :
            phase === "correct" ? "font-mono text-3xl font-medium text-status-ok" : "font-mono text-3xl font-medium text-fg"}>{digit}</Text>
        </View>
        <View className={["inline-8 flex-row flex-wrap gap-1 transition-all ease-out duration-200", wait, away ? "scale-100 opacity-100" : "scale-60 opacity-0"].join(" ")}>
          {codeBits(digit).map((lit, bit) => <View key={bit} className={lit ? "block-3.5 inline-3.5 rounded-sm bg-accent" : "block-3.5 inline-3.5 rounded-sm bg-accent/25"} />)}
        </View>
      </View>
    </View>
  </View>;
}

export type { CodeAnswer };

const cells = Array.from({ length: codeLength }, (_, index) => index);
const signs = { correct: "--rs-status-ok", wrong: "--rs-severity-critical", stopped: "--rs-severity-high" } as const;
const tones = {
  correct: "text-center font-sans text-base font-medium text-status-ok", wrong: "text-center font-sans text-base font-medium text-severity-critical",
  stopped: "text-center font-sans text-base font-medium text-severity-high", checking: "text-center font-sans text-base font-medium text-fg-muted",
};

// iOS aligns a paragraph like its first character, and a drawing has no alignment. So a hair space comes first.
const lead = "\u200A";

function Message({ tone, text, under }: { tone: keyof typeof tones; text: string; under: boolean }) {
  const paint = usePaint(tone === "checking" ? "--rs-fg-muted" : signs[tone]);
  const Sign = tone === "checking" ? undefined : tone === "correct" ? CircleCheck : tone === "wrong" ? CircleX : CircleAlert;
  return <Moment moment="rise" className={under ? "items-center pbs-7" : "items-center"}>
    <Text className={tones[tone]}>{Sign && lead}{Sign && <Sign accessible={false} size={16} color={paint} />}{Sign && "  "}{text}</Text>
  </Moment>;
}

// `hidden` keeps the state while the app is in the background and draws nothing, so the code is not in the app switcher.
export function CodeEntry({ label, locale, check, hidden = false, children }: {
  label: string; locale: Locale; check: (code: string) => Promise<CodeAnswer>; hidden?: boolean; children?: (code: CodeState) => ReactNode;
}) {
  const { t } = locale;
  const { reduced } = useContext(SkeletonPreferences);
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, focus] = useState(false);
  const [width, measure] = useState(0);
  const code = useCode({ check, hidden, words: { failed: t("errors.unknown"), incomplete: t("codeIncomplete") } });
  const { phase, slot, shown, text, toggle } = code;
  const pose = reduced ? "row" : poses[phase];
  const drawn = phase === "entry" ? code.code.length : shown.length;
  const message = phase === "checking" ? t("codeChecking") : phase === "correct" ? t("codeCorrect") : text;
  const tone = phase === "checking" || phase === "correct" ? phase : phase === "wrong" || phase === "entry" && shown.length === codeLength ? "wrong" : "stopped";

  // Each state is said once. The words on the screen are not a live region, so they are not said again.
  useEffect(() => { if (message && !hidden) AccessibilityInfo.announceForAccessibility(message); }, [message, hidden]);
  // Somebody who listens to the screen checks each digit before the code is sent.
  const chosen = useRef(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isScreenReaderEnabled().then(on => {
      if (active && on && !chosen.current) toggle(true);
      chosen.current = true;
    }).catch(() => { chosen.current = true; });
    return () => { active = false; };
  }, [toggle]);

  const { raised, reveal } = useContext(Page);
  const area = useRef<Part>(null);
  useEffect(() => {
    if (!raised || hidden) return;
    // The sentence has its place on the screen one frame later.
    const frame = requestAnimationFrame(() => { if (area.current) reveal?.(area.current); });
    return () => { cancelAnimationFrame(frame); };
  }, [raised, hidden, message, reveal]);

  if (hidden) return null;
  const mirrored = I18nManager.isRTL;
  return <View className="gap-2">
    <View accessible={false} className={"items-center transition-opacity duration-130 " + (pose === "ring" || pose === "shut" ? "opacity-0" : "opacity-100")}>
      <Text accessible={false} className="text-center font-sans text-lg font-semibold text-fg">{label}</Text>
    </View>
    <View className="relative mbs-3 block-16 inline-full" onLayout={event => { measure(event.nativeEvent.layout.width); }}>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        className={phase === "wrong" && !reduced ? "absolute inset-0 animate-bounce" : "absolute inset-0 animate-none"}>
        <Dial pose={pose} />
        <View className={"absolute inset-0 transition-transform " + ring[pose]}>
          <View className={[mirrored ? "absolute inset-0 flex-row-reverse" : "absolute inset-0 flex-row",
            reduced && phase === "checking" ? "animate-pulse" : "animate-none"].join(" ")}>
            {cells.map(index => <Box key={index} index={index} digit={shown[index] ?? ""} filled={index < drawn} pose={pose} phase={phase} reduced={reduced} />)}
          </View>
          <Sweep on={pose === "ring"} />
        </View>
        <View className={[mirrored ? "absolute inset-y-0 end-0 inline-1/6 px-1" : "absolute inset-y-0 start-0 inline-1/6 px-1", "transition-all duration-170 ease-out",
          cursor[slot], focused && !code.busy ? "opacity-100" : "opacity-0"].join(" ")}>
          <View className="flex-1 items-center justify-center rounded-lg border-2 border-accent bg-accent/10">
            {slot >= code.code.length && phase === "entry" && <View className="block-7 inline-0.5 animate-pulse rounded-full bg-accent" />}
          </View>
        </View>
        <Lens pose={pose} />
      </View>
      {/* The real field lies over the drawing, nearly invisible, so paste and autofill of the system work on it.
          It stays editable while a code is checked: closing the keyboard would move the page. */}
      <TextInput ref={field} autoFocus value={code.code} onChangeText={code.change} inputMode="numeric" textContentType="oneTimeCode"
        autoComplete="one-time-code" caretHidden contextMenuHidden={false} accessibilityLabel={label} accessibilityHint={t(code.manual ? "codeHintManual" : "codeHint")}
        accessibilityState={{ busy: code.busy }} selection={{ start: slot, end: Math.min(slot + 1, code.code.length) }}
        onFocus={() => { focus(true); }} onBlur={() => { focus(false); }} onSubmitEditing={code.submit}
        onPressIn={event => { if (width) code.move(Math.floor(event.nativeEvent.locationX / width * codeLength)); }}
        onKeyPress={event => {
          // The same digit on a full box changes no text, so it would not move on.
          const { key } = event.nativeEvent;
          if (slot < code.code.length && phoneDigits(key) === code.code[slot]) code.move(slot + 1);
        }}
        className="absolute inset-0 p-0 text-base text-fg opacity-2" />
    </View>
    <View ref={area} className="min-block-18 justify-start pbs-2">
      {message ? <Message key={message} tone={tone} text={message} under={pose === "ring" || pose === "shut"} /> :
        <Text accessible={false} className="text-center font-sans text-sm text-fg-muted">{t(code.manual ? "codeHintManual" : "codeHint")}</Text>}
    </View>
    {(code.manual || code.retry) && <Action icon={code.retry ? RefreshCw : ShieldCheck} label={t(code.retry ? "retry" : "mfaVerify")} disabled={code.busy} onPress={code.submit} />}
    <Pressable accessibilityRole="button" disabled={code.busy} accessibilityState={{ disabled: code.busy }} onPress={() => { toggle(); field.current?.focus(); }}
      className="min-block-14 items-center justify-center rounded-lg px-4 active:opacity-60 disabled:opacity-40">
      <Text className="text-center font-sans text-sm font-medium text-fg-muted underline">{t(code.manual ? "codeAuto" : "codeManual")}</Text>
    </Pressable>
    {children?.(code)}
  </View>;
}
