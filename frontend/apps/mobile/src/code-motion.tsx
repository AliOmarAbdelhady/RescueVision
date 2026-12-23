import type { PropsWithChildren } from "react";
import Animated, { Easing, Keyframe, ReduceMotion } from "react-native-reanimated";
import { styled } from "react-native-css/native";
import type { MotionProps } from "@rescuevision/ui/native";

const Layer = styled(Animated.View);
const land = () => Easing.bezier(0.23, 1, 0.32, 1);

// The moments of the code entry that happen once. Its states are transitions on the views themselves.
// Factories: a Keyframe's builder methods mutate it, so every element gets its own.
const moments = {
  // A sentence under the boxes.
  rise: () => new Keyframe({
    0: { opacity: 0, transform: [{ translateY: 4 }] },
    100: { opacity: 1, transform: [{ translateY: 0 }], easing: land() },
  }).duration(270).delay(130),
  // The answer of the lens to a right code.
  wave: () => new Keyframe({
    0: { opacity: 0.9, transform: [{ scale: 1 }] },
    100: { opacity: 0, transform: [{ scale: 3 }], easing: land() },
  }).duration(540).delay(130),
  // The page behind a right code comes forward from where the lens was.
  open: () => new Keyframe({
    0: { opacity: 0, transform: [{ scale: 0.94 }] },
    100: { opacity: 1, transform: [{ scale: 1 }], easing: land() },
  }).duration(420),
};
// The page of the code goes forward and away once the next one is there. With reduced motion it only fades.
const exits = {
  through: () => new Keyframe({
    0: { opacity: 1, transform: [{ scale: 1 }] },
    100: { opacity: 0, transform: [{ scale: 1.14 }], easing: land() },
  }).duration(340),
  fade: () => new Keyframe({ 0: { opacity: 1 }, 100: { opacity: 0 } }).duration(200).reduceMotion(ReduceMotion.Never),
};

export function CodeMotion({ moment, leave, className, children }: PropsWithChildren<MotionProps>) {
  return <Layer entering={moment && moments[moment]()} exiting={leave && exits[leave]()} className={className}>{children}</Layer>;
}
