import { MapPinned, type LucideIcon } from "lucide-react-native";
import { useWindowDimensions, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useNativeVariable } from "react-native-css/native";
import { Action, Bone, type BoneSize } from "@rescuevision/ui/native";

const idle = () => undefined;

// A control of the screen before it can be used: the real one if its words are known, else with a bar.
// `long` words, such as the name of an incident, take two lines on a narrow phone.
export function Known({ icon, label = "", bone, primary, closed, quiet, long, start }: {
  icon: LucideIcon; label?: string; bone?: BoneSize; primary?: boolean; closed?: boolean; quiet?: boolean; long?: boolean; start?: boolean;
}) {
  const narrow = useWindowDimensions().width < 420;
  return <Action icon={icon} label={label} bone={long && !narrow ? "xl" : bone} long={long && narrow} start={start} variant={quiet ? "quiet" : primary ? "primary" : "secondary"}
    expanded={closed ? false : undefined} onPress={idle} />;
}

// One event of a history: what happened and when, beside its line.
export function EntryGhost({ accent, size = "lg" }: { accent?: boolean; size?: BoneSize }) {
  return <View className={accent ? "gap-1 border-s-2 border-accent ps-3" : "gap-1 border-s-2 border-gold/50 ps-3"}>
    <Bone size={size} type="font-sans text-base font-semibold" />
    <Bone size="md" type="font-sans text-sm" />
  </View>;
}

// One centred sentence, where a short list may turn out empty.
export function SentenceGhost({ tight }: { tight?: boolean }) {
  return <View className={tight ? "items-center py-2" : "items-center py-4"}><Bone size="lg" /></View>;
}

// W1 placeholder artwork in SVG viewBox units. Streets that belong to no real place, with no marks on them.
const streets = "M-10 62H410M-10 148H410M-10 236H410M-10 318H410M58-10V394M146-10V394M238-10V394M326-10V394M58 104H146M238 190H326M146 278H238M102 148V236M282 62V148";
const river = "M-10 330C90 312 120 240 196 214S300 120 410 74";
export function MapGhost() {
  const ink = useNativeVariable("--rs-fg-muted");
  const paint = typeof ink === "string" ? ink : undefined;
  return <View className="absolute inset-0 items-center justify-center overflow-hidden bg-surface">
    <View accessible={false} className="absolute inset-0">
      <Svg viewBox="0 0 400 384" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" accessible={false} fill="none" stroke={paint}>
        <Path d={streets} opacity=".34" strokeWidth="2" />
        <Path d={river} opacity=".5" strokeWidth="7" strokeLinecap="round" />
        <Circle cx="196" cy="214" r="26" opacity=".5" strokeWidth="2" />
      </Svg>
    </View>
    <MapPinned accessible={false} color={paint} />
  </View>;
}
