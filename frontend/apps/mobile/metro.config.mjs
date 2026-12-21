import { getDefaultConfig } from "expo/metro-config";
import { withNativewind } from "nativewind/metro";

export default withNativewind(getDefaultConfig(import.meta.dirname), {
  warnings: "summary",
  // These theme paints are consumed by native gradients outside of CSS.
  inlineVariables: { exclude: ["--field-clear", "--field-highlight"] },
});
