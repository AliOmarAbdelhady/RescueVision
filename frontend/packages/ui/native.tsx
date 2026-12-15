import { Pressable, Text, TextInput, View } from "react-native";
import { Boundary, freshness, type ActionProps, type BoundaryProps, type FieldProps } from "./shared";

const actions = {
  primary: "min-block-11 min-inline-11 justify-center rounded-md bg-accent px-4 py-2",
  secondary: "min-block-11 min-inline-11 justify-center rounded-md border border-fg-muted bg-surface-raised px-4 py-2",
};

export function Action({ label, onPress, disabled, variant = "primary" }: ActionProps) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
      accessibilityState={{ disabled }} onPress={onPress} className={actions[variant]}>
      <Text className={variant === "primary" ? "text-center text-surface" : "text-center text-fg"}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, value, onChange, maxLength, error, secret, readOnly }: FieldProps) {
  return (
    <View className="gap-2">
      <Text className="text-fg">{label}</Text>
      <TextInput readOnly={readOnly} accessibilityLabel={label} accessibilityHint={error} maxLength={maxLength}
        value={value} onChangeText={onChange} secureTextEntry={secret}
        className="min-block-11 rounded-md border border-fg-muted bg-surface px-3 text-fg" />
      {error && <Text accessibilityRole="alert" className="text-fg">{error}</Text>}
    </View>
  );
}

export function RecoveryBoundary(props: BoundaryProps) {
  const { locale, updatedAt } = props;
  return <Boundary {...props} fallback={(retry) => (
    <View className="gap-3 rounded-lg bg-surface-raised p-4">
      <Text accessibilityRole="alert" className="text-fg">{locale.t("failure")}</Text>
      <Text className="text-fg">{freshness(locale, updatedAt)}</Text>
      <Action label={locale.t("retry")} onPress={retry} />
    </View>
  )} />;
}
