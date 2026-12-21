import { useNativeVariable } from "react-native-css/native";
import Svg, { Defs, Pattern, Path, Rect, Circle } from "react-native-svg";

// W1 brand artwork. The survey grid uses SVG coordinates and the theme accent.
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
    <Svg width="100%" height="100%" viewBox="0 0 400 840" preserveAspectRatio="xMidYMid slice" fill="none" stroke={accent}>
      <Circle cx="354" cy="606" r="228" opacity=".18" />
      <Circle cx="354" cy="606" r="217" strokeWidth="11" strokeDasharray="1 6.575" opacity=".25" />
      <Circle cx="354" cy="606" r="176" opacity=".14" />
      <Circle cx="354" cy="606" r="118" strokeDasharray="10 5.446" opacity=".14" />
      <Path d="M0 606h400M354 310v530M171 423l109 109m0 148L111 849M0 748h70l44-44h54" opacity=".2" />
      <Path d="M0 120h82l32 32h145l67 67h74M0 130h76l32 32h62" opacity=".17" />
    </Svg>
  </Svg>;
}
