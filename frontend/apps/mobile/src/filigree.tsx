import { memo } from "react";
import { View } from "react-native";
import { styled, useNativeVariable } from "react-native-css/native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Path } from "react-native-svg";

const Wash = styled(LinearGradient);

// W1 brand artwork. SVG linework is independent of live tracks. One path per ink keeps the
// number of native views constant for long virtualized lists of missions.
const contours = Array.from({ length: 13 }, (_, i) =>
  `M${String(6+i*8)} -4 C${String(112+i*6)} 35 62 ${String(82+i*3)} 178 ${String(70+i*4)} S230 129 268 94`).join(" ");
const motifs = {
  relief: {
    lines: contours,
    trace: "M45 -4C130 35 62 97 178 90S230 129 268 94",
    x: 178, y: 90,
  },
  signals: {
    lines: [14, 24, 40, 56, 65, 82, 101, 112, 129, 150, 172].map(r =>
      `M${String(191-r)} 22a${String(r)} ${String(r)} 0 1 0 ${String(2*r)} 0a${String(r)} ${String(r)} 0 1 0 -${String(2*r)} 0`).join(" "),
    trace: "M38 78h60l13-17h22l22-39h36l22 25h38",
    x: 191, y: 22,
  },
  routes: {
    lines: "M60 -5l48 48-35 35 14 14-15 15M113 -5l58 58-82 82M150 -5l52 52-54 54 33 33M238 -5l-50 50 25 25-47 47M175 -9l68 68-73 73M90 -9l58 58-30 30 35 35M37 85l68-68M98 103l56-56M182 0L66 116M160 -4l-83 83M232 5l-42 42 37 37 17-17",
    trace: "M54 38h44l28 28h38l31-31v-46",
    x: 164, y: 66,
  },
  reports: {
    lines: "M60 18h60l40 40h110M60 24h57l41 41h95M0 2h121l40 40h33l33-33h33M100 0l71 71h33l43 43M146 0l25 25h20l25-25M100 30l35 35h12l37 37h45M136 0l35 35h20l25-25M115 72h12l37 37h65M80 30l35 35M122 0l40 40M218 42h26",
    trace: "M90 10h30l40 40h48l27-27h22",
    x: 208, y: 50,
  },
};

export const Filigree = memo(function Filigree({ motif, reverse }: { motif: keyof typeof motifs; reverse: boolean }) {
  const gold = useNativeVariable("--rs-gold");
  const accent = useNativeVariable("--rs-accent");
  const clear = useNativeVariable("--field-clear");
  if (typeof gold !== "string" || typeof accent !== "string" || typeof clear !== "string") return null;
  const { lines, trace, x, y } = motifs[motif];
  return <View accessible={false} pointerEvents="none" className="absolute inset-0 overflow-hidden rounded-xl">
    <Wash colors={[gold, clear, accent]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} className="absolute inset-0 opacity-10" />
    <View className={reverse ? "absolute start-0 block-32 inline-60 -scale-x-100" : "absolute end-0 block-32 inline-60"}>
      <Svg width="100%" height="100%" viewBox="0 0 240 128" fill="none" accessible={false}>
        <Path d={lines} stroke={accent} opacity=".14" />
        <Path d={trace} stroke={gold} strokeWidth="1.5" opacity=".26" />
        <Circle cx={x} cy={y} r="7" stroke={gold} strokeDasharray="1 2" opacity=".46" />
        <Circle cx={x} cy={y} r="2.5" fill={gold} opacity=".6" />
      </Svg>
    </View>
  </View>;
});

export function Rim() {
  const gold = useNativeVariable("--rs-gold");
  const clear = useNativeVariable("--field-clear");
  const light = useNativeVariable("--field-highlight");
  if (typeof gold !== "string" || typeof clear !== "string" || typeof light !== "string") return null;
  return <>
    <Wash colors={[light, clear, clear, gold]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      className="absolute inset-0 opacity-15" />
    <Wash colors={[clear, gold, light, clear]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
      className="mx-3 block-px opacity-70" />
  </>;
}

// The soft light that crosses a loading region. It fades out before both of its sides.
export function Band() {
  const clear = useNativeVariable("--field-clear");
  const light = useNativeVariable("--rs-accent");
  if (typeof clear !== "string" || typeof light !== "string") return null;
  return <Wash colors={[clear, light, clear]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} className="flex-1 opacity-15" />;
}
