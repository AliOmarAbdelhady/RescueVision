import { useNativeVariable } from "react-native-css/native";
import Svg, { Defs, Pattern, Path, Rect, Circle } from "react-native-svg";

// Decorative survey marks stay behind every screen, including map surfaces.
export function Survey() {
  const accent = useNativeVariable("--rs-accent");
  if (typeof accent !== "string") return null;
  return <Svg width="100%" height="100%" accessible={false}>
    <Defs>
      <Pattern id="survey" patternUnits="userSpaceOnUse" width="160" height="160">
        <Path d="M0 160V0H160M80 0V160M0 80H160" stroke={accent} opacity=".06" fill="none" />
        <Path d="M73 80H87M80 73V87" stroke={accent} opacity=".24" />
        <Circle cx="80" cy="80" r="13" stroke={accent} opacity=".08" fill="none" />
      </Pattern>
    </Defs>
    <Rect width="100%" height="100%" fill="url(#survey)" />
  </Svg>;
}
