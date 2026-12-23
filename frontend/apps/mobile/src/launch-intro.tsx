import { useCallback, useEffect, useRef } from "react";
import { I18nManager, Image, Pressable, View } from "react-native";
import Animated, { Easing, Keyframe, useReducedMotion } from "react-native-reanimated";
import { styled } from "react-native-css/native";
import * as SplashScreen from "expo-splash-screen";
import type { language } from "@rescuevision/i18n";
import { fieldTheme } from "./appearance";
import { Dial } from "./material";
import iris from "../iris.png";

const Layer = styled(Animated.View);
const Glyph = styled(Animated.Text);
type Locale = ReturnType<typeof language>;

const ENTER = Easing.bezier(0.23, 1, 0.32, 1);
const MOVE = Easing.bezier(0.77, 0, 0.175, 1);

// Milliseconds from the first frame after the native splash. The app mounts underneath
// from the start, so the intro never delays data, sign-in or SOS. A tap ends it early.
export const introTiming = {
  full: { ring: 120, pulse: 220, lift: 600, letters: 780, stagger: 42, underline: 1400, exit: 2200 },
  reduced: { ring: 0, pulse: 0, lift: 0, letters: 200, stagger: 0, underline: 200, exit: 1100 },
};

// The mark starts where the native splash drew the iris (screen centre), then rises
// into its resting place above the wordmark. Ends at the natural layout, so nothing jumps.
const SPLASH_OFFSET = 34;

// Factories: a Keyframe's builder methods mutate it, so every element gets its own.
const motion = {
  ring: () => new Keyframe({
    0: { opacity: 0, transform: [{ scale: 0.82 }, { rotate: "-40deg" }] },
    100: { opacity: 1, transform: [{ scale: 1 }, { rotate: "0deg" }], easing: ENTER },
  }).duration(760),
  focus: () => new Keyframe({
    0: { transform: [{ scale: 1 }] },
    45: { transform: [{ scale: 0.94 }], easing: MOVE },
    100: { transform: [{ scale: 1 }], easing: ENTER },
  }).duration(820),
  sonar: () => new Keyframe({
    0: { opacity: 0, transform: [{ scale: 0.9 }] },
    12: { opacity: 0.7, transform: [{ scale: 1 }] },
    100: { opacity: 0, transform: [{ scale: 1.8 }], easing: ENTER },
  }).duration(1150),
  lift: () => new Keyframe({
    0: { transform: [{ translateY: SPLASH_OFFSET }] },
    100: { transform: [{ translateY: 0 }], easing: MOVE },
  }).duration(650),
  rise: () => new Keyframe({
    0: { opacity: 0, transform: [{ translateY: 18 }, { scale: 0.92 }] },
    100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: ENTER },
  }).duration(520),
  draw: () => new Keyframe({
    0: { opacity: 0, transform: [{ scaleX: 0 }] },
    100: { opacity: 1, transform: [{ scaleX: 1 }], easing: ENTER },
  }).duration(560),
  appear: () => new Keyframe({
    0: { opacity: 0 },
    100: { opacity: 1, easing: ENTER },
  }).duration(300),
  leave: () => new Keyframe({
    0: { opacity: 1, transform: [{ scale: 1 }] },
    100: { opacity: 0, transform: [{ scale: 1.06 }], easing: ENTER },
  }).duration(380),
  fade: () => new Keyframe({
    0: { opacity: 1 },
    100: { opacity: 0, easing: ENTER },
  }).duration(250),
};

// Latin wordmarks rise letter by letter. Arabic letters join, so Arabic rises word by word,
// on a taller line: its dots stand above the height of a Latin capital.
export function wordmarkPieces(locale: Locale) {
  const split = (word: string) => locale.dir === "rtl" ? [word] : Array.from(word);
  return [
    ...split(locale.t("brandFirst").trim()).map(text => ({ text, tone: "fg" as const })),
    ...split(locale.t("brandSecond").trim()).map(text => ({ text, tone: "wordmark" as const })),
  ];
}

export function LaunchIntro({ locale, done }: { locale: Locale; done: () => void }) {
  const reduced = useReducedMotion();
  const time = reduced ? introTiming.reduced : introTiming.full;
  const finished = useRef(false);
  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    done();
  }, [done]);

  useEffect(() => {
    const timer = setTimeout(finish, time.exit);
    return () => { clearTimeout(timer); };
  }, [finish, time]);

  const reverse = (locale.dir === "rtl") !== I18nManager.isRTL;
  const row = locale.dir === "rtl" ? reverse ? "flex-row-reverse gap-3" : "flex-row gap-3" : "flex-row gap-0.5";
  return <Layer exiting={reduced ? motion.fade() : motion.leave()} className="absolute inset-0">
    <View className={fieldTheme(locale, false)}>
      <Pressable accessibilityRole="button" accessibilityLabel={locale.t("appName")} accessibilityHint={locale.t("skipIntro")}
        onPress={finish} onLayout={() => { SplashScreen.hideAsync().catch(finish); }}
        className="flex-1 items-center justify-center gap-2 bg-surface">
        <Layer entering={reduced ? undefined : motion.lift().delay(time.lift)} className="block-56 inline-56 items-center justify-center">
          {!reduced && <Layer entering={motion.sonar().delay(time.pulse)}
            className="absolute block-48 inline-48 rounded-full border-2 border-accent opacity-0" />}
          <Layer entering={reduced ? motion.appear() : motion.ring().delay(time.ring)} className="absolute inset-0">
            <Dial reduced={reduced} />
          </Layer>
          <Layer entering={reduced ? undefined : motion.focus().delay(time.ring)}>
            <Image accessible={false} source={iris} resizeMode="contain" className="block-48 inline-48" />
          </Layer>
        </Layer>
        <View className="items-center gap-3">
          <View className={row}>
            {wordmarkPieces(locale).map((piece, index) => <Glyph key={`${piece.text}-${String(index)}`} accessible={false}
              entering={(reduced ? motion.appear() : motion.rise()).delay(time.letters + index * time.stagger)}
              className={(piece.tone === "fg" ? "text-fg" : "text-wordmark") + (locale.dir === "rtl"
                ? " font-display text-5xl leading-normal font-bold" : " font-display text-5xl font-bold uppercase")}>{piece.text}</Glyph>)}
          </View>
          <Layer entering={(reduced ? motion.appear() : motion.draw()).delay(time.underline)}
            className="block-0.5 inline-24 rounded-full bg-gold" />
        </View>
      </Pressable>
    </View>
  </Layer>;
}
