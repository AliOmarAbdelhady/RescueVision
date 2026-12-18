import { Pressable, Text, TextInput, View } from "react-native";
import { Boundary, freshness, type ActionProps, type BoundaryProps, type FieldProps } from "./shared";

const actions = {
  primary: "min-block-12 min-inline-12 justify-center rounded-lg bg-accent px-4 py-3 active:opacity-75 disabled:opacity-60",
  secondary: "min-block-12 min-inline-12 justify-center rounded-lg border border-fg-muted bg-surface-raised px-4 py-3 active:opacity-75 disabled:opacity-60",
};

export function Action({ label, onPress, disabled, variant = "primary" }: ActionProps) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
      accessibilityState={{ disabled }} onPress={onPress} className={actions[variant]}>
      <Text className={variant === "primary" ? "text-center text-base font-semibold text-surface" : "text-center text-base font-medium text-fg"}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, value, onChange, maxLength, error, secret, readOnly }: FieldProps) {
  return (
    <View className="gap-2">
      <Text className="text-sm font-medium text-fg">{label}</Text>
      <TextInput readOnly={readOnly} accessibilityLabel={label} accessibilityHint={error} maxLength={maxLength}
        value={value} onChangeText={onChange} secureTextEntry={secret}
        className={error
          ? "min-block-12 rounded-lg border border-severity-critical bg-surface px-4 py-3 text-base text-fg"
          : "min-block-12 rounded-lg border border-fg-muted bg-surface px-4 py-3 text-base text-fg focus:border-accent"} />
      {error && <Text accessibilityRole="alert" className="text-sm font-medium text-severity-critical">{error}</Text>}
    </View>
  );
}

export function RecoveryBoundary(props: BoundaryProps) {
  const { locale, updatedAt } = props;
  return <Boundary {...props} fallback={(retry) => (
    <View className="gap-3 rounded-lg border border-border bg-surface-raised p-5">
      <Text accessibilityRole="alert" className="text-base font-semibold text-severity-critical">{locale.t("failure")}</Text>
      <Text className="text-sm text-fg-muted">{freshness(locale, updatedAt)}</Text>
      <Action label={locale.t("retry")} onPress={retry} />
    </View>
  )} />;
}
