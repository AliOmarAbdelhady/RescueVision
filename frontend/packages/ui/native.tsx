import { Eye, EyeOff } from "lucide-react-native";
import { useNativeVariable } from "react-native-css/native";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Boundary, freshness, type ActionProps, type BoundaryProps, type FieldProps } from "./shared";

const actions = {
  primary: "min-block-12 min-inline-12 justify-center rounded-xl border border-fg/20 bg-accent px-5 py-3 motion-safe:transition-transform motion-safe:active:scale-95 active:opacity-75 disabled:opacity-60",
  secondary: "min-block-12 min-inline-12 justify-center rounded-xl border border-fg-muted/75 bg-glass px-5 py-3 motion-safe:transition-transform motion-safe:active:scale-95 active:opacity-75 disabled:opacity-60",
};

export function Action({ label, onPress, disabled, variant = "primary" }: ActionProps) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
      accessibilityState={{ disabled }} onPress={onPress} className={actions[variant]}>
      <Text className={variant === "primary" ? "text-center font-sans text-base font-semibold text-surface" : "text-center font-sans text-base font-medium text-fg"}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, value, onChange, maxLength, error, secret, readOnly, passwordLocale }: FieldProps) {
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
        <TextInput readOnly={readOnly} accessibilityLabel={label} accessibilityHint={error} maxLength={maxLength}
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
