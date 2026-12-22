import { getDefaultConfig } from "expo/metro-config";
import { withNativewind } from "nativewind/metro";

export default withNativewind(getDefaultConfig(import.meta.dirname), {
  warnings: "summary",
  // Native gradients and Reanimated read these variables outside CSS.
  inlineVariables: { exclude: ["--field-clear", "--field-highlight", "--field-press", "--field-enter"] },
});
