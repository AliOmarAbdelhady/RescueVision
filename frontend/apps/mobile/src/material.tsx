import { I18nManager, View } from "react-native";
import { styled, useNativeVariable } from "react-native-css/native";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import Svg, { Circle, G, Path } from "react-native-svg";

import { Filigree, Rim } from "./filigree";

const Glass = styled(GlassView);

interface MaterialProps { light: boolean; reduced: boolean; opaque: boolean; rtl: boolean }

// W1 brand artwork. Coordinates and stroke widths are in the dial's SVG viewBox.
export function Dial({ reduced, cropped = false }: { reduced: boolean; cropped?: boolean }) {
  const accent = useNativeVariable("--rs-accent");
  const gold = useNativeVariable("--rs-gold");
  if (typeof accent !== "string" || typeof gold !== "string") return null;
  return <View accessible={false} pointerEvents="none" className="absolute inset-0">
    <Svg viewBox="0 0 240 240" width="100%" height="100%" accessible={false} fill="none" stroke={accent}>
      <Circle cx="120" cy="120" r="115" opacity=".44" />
      <Circle cx="120" cy="120" r="105" opacity=".42" strokeWidth="7" strokeDasharray="1 4.498" />
      <Circle cx="120" cy="120" r="89" opacity=".18" />
      <Circle cx="120" cy="120" r="62" opacity=".28" strokeDasharray="8 5" />
      <Path d="M0 120h46m148 0h46M120 0v46m0 148v46M44 44l22 22m108 108 22 22M44 196l22-22M174 66l22-22" opacity=".32" />
    </Svg>
    <View className={reduced ? "absolute inset-0" : "absolute inset-0 animate-spin"}>
      <Svg viewBox="0 0 240 240" width="100%" height="100%" accessible={false} fill="none" stroke={gold}>
        {(cropped ? [0, 120, 240] : [0]).map(angle => <G key={angle} transform={`rotate(${String(angle)} 120 120)`} opacity={angle ? ".6" : "1"}>
          <Path d="M14 165a115 115 0 0 1 11-110" strokeWidth="3" strokeLinecap="round" />
          <Path d="M12 159a115 115 0 0 1 13-104" strokeWidth="5" opacity=".28" />
          <Circle cx="25" cy="55" r="3" fill={gold} />
        </G>)}
      </Svg>
    </View>
  </View>;
}

export function Material({ light, reduced, opaque, rtl, instrument = false }: MaterialProps & { instrument?: boolean }) {
  const native = !opaque && isLiquidGlassAvailable();
  return <View accessible={false} pointerEvents="none" className="absolute inset-0 overflow-hidden rounded-xl">
    {native && <Glass className="absolute inset-0 rounded-xl" glassEffectStyle="regular" colorScheme={light ? "light" : "dark"} />}
    <View className={opaque ? "absolute inset-0 bg-surface-raised" : native ?
      "absolute inset-0 bg-surface-raised/60" : "absolute inset-0 bg-glass"} />
    {!opaque && <Rim />}
    {!opaque && instrument && <Filigree motif="reports" reverse={rtl !== I18nManager.isRTL} />}
    {!opaque && instrument && <View className={rtl !== I18nManager.isRTL
      ? "absolute -start-16 -inset-bs-20 block-56 inline-56 opacity-45"
      : "absolute -end-16 -inset-bs-20 block-56 inline-56 opacity-45"}>
      <View className={rtl ? "flex-1 rotate-180" : "flex-1"}><Dial reduced={reduced} cropped /></View>
    </View>}
    {!opaque && <View className="absolute inset-0 rounded-xl border border-gold/30" />}
  </View>;
}
