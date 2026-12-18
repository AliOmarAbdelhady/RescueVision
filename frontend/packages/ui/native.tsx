import { PhoneForm } from "./phone";
import { ChevronDown, Eye, EyeOff, type LucideIcon } from "lucide-react-native";
import { useNativeVariable } from "react-native-css/native";
import { createContext, useContext, useState, type ReactNode } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Boundary, freshness, type ActionProps, type BoundaryProps, type FieldProps } from "./shared";

const actions = {
  primary: "min-block-12 min-inline-12 justify-center rounded-xl border border-transparent bg-accent px-5 py-3 motion-safe:transition-transform motion-safe:active:scale-95 active:opacity-75 disabled:opacity-60",
  selected: "min-block-12 min-inline-12 justify-center rounded-xl border border-accent/30 border-s-2 border-s-gold bg-field px-5 py-3 motion-safe:transition-transform motion-safe:active:scale-95 active:opacity-75 disabled:opacity-60",
  secondary: "min-block-12 min-inline-12 justify-center rounded-xl border border-border bg-field/60 px-5 py-3 motion-safe:transition-transform motion-safe:active:scale-95 active:opacity-75 disabled:opacity-60",
};

function DisclosureIcon({ expanded, primary }: { expanded: boolean; primary: boolean }) {
  const tint = useNativeVariable(primary ? "--rs-surface" : expanded ? "--rs-gold" : "--rs-accent");
  return <View accessible={false} className={expanded
    ? "rotate-180 motion-safe:transition-transform motion-safe:duration-200"
    : "rotate-0 motion-safe:transition-transform motion-safe:duration-200"}>
    <ChevronDown color={typeof tint === "string" ? tint : undefined} />
  </View>;
}

export function Action({ label, onPress, disabled, variant = "primary", expanded, pressed }: ActionProps & { expanded?: boolean; pressed?: boolean }) {
  const state = expanded || pressed ? "selected" : pressed === false ? "secondary" : variant;
  const primary = state === "primary";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
      accessibilityState={{ disabled, expanded, selected: pressed }} onPress={onPress} className={actions[state]}>
      {expanded !== undefined ? <View className="flex-row items-center gap-3">
        <Text className={primary ? "flex-1 font-sans text-base font-semibold text-surface" : "flex-1 font-sans text-base font-medium text-fg"}>{label}</Text>
        <DisclosureIcon expanded={expanded} primary={primary} />
      </View> :
      <Text className={primary ? "text-center font-sans text-base font-semibold text-surface" : "text-center font-sans text-base font-medium text-fg"}>{label}</Text>}
    </Pressable>
  );
}

export function Field({ label, value, onChange, maxLength, error, secret, readOnly, passwordLocale, inputMode }: FieldProps) {
  const [focused, focus] = useState(false);
  const [visible, reveal] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  const tint = useNativeVariable(visible ? "--rs-gold" : "--rs-fg-muted");
  const lifted = focused || value.length > 0;
  return (
    <View className="gap-2 pbs-2">
      <View className={error
        ? "relative min-block-14 flex-row items-center rounded-xl border border-severity-critical bg-field"
        : focused ? "relative min-block-14 flex-row items-center rounded-xl border border-gold bg-field"
          : "relative min-block-14 flex-row items-center rounded-xl border border-field-edge bg-field"}>
        <TextInput inputMode={inputMode} readOnly={readOnly} accessibilityLabel={label} accessibilityHint={error} maxLength={maxLength}
          onFocus={() => { focus(true); }} onBlur={() => { focus(false); }}
          value={value} onChangeText={onChange} secureTextEntry={secret && !visible}
          className="min-block-14 flex-1 px-4 py-3 font-sans text-base text-fg" />
        {secret && passwordLocale && <Pressable accessibilityRole="button"
          accessibilityLabel={passwordLocale.t(visible ? "hidePassword" : "showPassword")}
          onPress={() => { reveal(!visible); }}
          className="min-block-12 min-inline-12 items-center justify-center rounded-full active:opacity-60 motion-safe:transition-transform motion-safe:active:scale-90">
          <Icon color={typeof tint === "string" ? tint : undefined} />
        </Pressable>}
        <View pointerEvents="none" className={lifted
          ? "absolute start-3 max-inline-11/12 -translate-y-7 rounded-md bg-field px-1 motion-safe:transition-transform motion-safe:duration-200"
          : "absolute start-3 max-inline-11/12 translate-y-0 rounded-md bg-field px-1 motion-safe:transition-transform motion-safe:duration-200"}>
          <Text accessible={false} numberOfLines={1} className={focused
            ? "font-sans text-sm font-medium text-gold"
            : "font-sans text-sm font-medium text-fg-muted"}>{label}</Text>
        </View>
      </View>
      {error && <Text accessibilityRole="alert" className="font-sans text-sm font-medium text-severity-critical">{error}</Text>}
    </View>
  );
}

export function RecoveryBoundary(props: BoundaryProps) {
  const { locale, updatedAt } = props;
  return <Boundary {...props} fallback={(retry) => (
    <View className="gap-3 rounded-lg border border-border bg-surface-raised p-5">
      <Text accessibilityRole="alert" className="font-sans text-base font-semibold text-severity-critical">{locale.t("failure")}</Text>
      <Text className="font-sans text-sm text-fg-muted">{freshness(locale, updatedAt)}</Text>
      <Action label={locale.t("retry")} onPress={retry} />
    </View>
  )} />;
}

export function SectionHeading({ label, icon: Icon }: { label: string; icon: LucideIcon }) {
  const gold = useNativeVariable("--rs-gold");
  const material = useContext(PanelScene);
  return <View className="flex-row items-center gap-3">
    <View accessible={false} className="block-11 inline-11 items-center justify-center rounded-full bg-field">
      {material?.dial}
      <Icon color={typeof gold === "string" ? gold : undefined} />
    </View>
    <Text accessibilityRole="header" className="flex-1 font-sans text-xl font-semibold text-fg">{label}</Text>
  </View>;
}

export const PanelScene = createContext<{ identity: ReactNode; dial: ReactNode } | null>(null);

export function FieldPanel({ children, tone = "standard" }: { children: ReactNode; tone?: "standard" | "critical" | "identity" }) {
  const scene = useContext(PanelScene);
  if (tone === "identity") return <View className={scene ? "relative overflow-hidden rounded-xl" : "relative overflow-hidden rounded-xl border border-border bg-glass"}>
    {scene?.identity}
    <View className="gap-3 p-4">{children}</View>
  </View>;
  return <View className={tone === "critical"
    ? "gap-4 rounded-xl border border-severity-critical bg-glass p-4"
    : "gap-4 rounded-xl border border-border bg-glass p-4"}>
    {children}
  </View>;
}

export function PhoneProof(props: Omit<Parameters<typeof PhoneForm>[0], "Action" | "Field" | "wrap">) {
  return <PhoneForm {...props} Action={Action} Field={Field} />;
}

export * from "./citizen-fields";
