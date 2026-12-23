import { PhoneForm } from "./phone";
import { Check, ChevronDown, Eye, EyeOff, MessageSquareText, RefreshCw, ShieldCheck, type LucideIcon } from "lucide-react-native";
import { useNativeVariable } from "react-native-css/native";
import { createContext, useContext, useState, type ReactNode } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Bone, type BoneSize } from "./native-skeleton";
import { Boundary, freshness, type ActionProps, type BoundaryProps, type FieldProps } from "./shared";

const actions = {
  primary: "min-block-14 min-inline-14 justify-center rounded-xl border border-accent/40 bg-accent px-4 py-3 motion-safe:transition-transform motion-safe:active:scale-95 active:opacity-75 disabled:opacity-60",
  urgent: "min-block-14 min-inline-14 justify-center rounded-xl border border-severity-critical bg-severity-critical px-4 py-3 active:opacity-75 disabled:opacity-60",
  selected: "min-block-14 min-inline-14 justify-center rounded-lg border border-accent bg-accent/10 px-3 py-2 active:opacity-75 disabled:opacity-60",
  secondary: "min-block-14 min-inline-14 justify-center rounded-lg border border-border bg-field/70 px-3 py-2 active:opacity-75 disabled:opacity-60",
  disclosure: "min-block-14 min-inline-14 justify-center rounded-lg py-2 active:opacity-60 disabled:opacity-60",
  quiet: "min-block-14 min-inline-14 justify-center rounded-full px-2 active:opacity-60 disabled:opacity-60",
};
const words = {
  primary: "shrink text-center font-sans text-base font-semibold text-surface",
  urgent: "shrink text-center font-sans text-base font-semibold text-surface",
  selected: "shrink text-center font-sans text-base font-semibold text-fg",
  secondary: "shrink text-center font-sans text-base font-medium text-fg",
  disclosure: "flex-1 font-sans text-base font-semibold text-fg",
  quiet: "shrink text-center font-sans text-sm font-semibold text-accent",
};

function DisclosureIcon({ expanded }: { expanded: boolean }) {
  const tint = useNativeVariable("--rs-accent");
  return <View accessible={false} className={expanded
    ? "rotate-180 motion-safe:transition-transform motion-safe:duration-200"
    : "rotate-0 motion-safe:transition-transform motion-safe:duration-200"}>
    <ChevronDown color={typeof tint === "string" ? tint : undefined} />
  </View>;
}

// `bone` draws the same control inside a skeleton while its words are not known; `long` bones take two lines.
// `start` is for a list of names to choose from: they line up at the reading edge.
export function Action({ label, onPress, disabled, icon: Icon, variant = "primary", expanded, pressed, bone, long, start }: Omit<ActionProps, "variant"> & {
  icon?: LucideIcon; variant?: ActionProps["variant"] | "quiet" | "urgent"; expanded?: boolean; pressed?: boolean; bone?: BoneSize; long?: boolean; start?: boolean;
}) {
  const state = expanded !== undefined ? "disclosure" : pressed ? "selected" : pressed === false ? "secondary" : variant;
  const type = start ? "font-sans text-base font-medium" : state === "disclosure" ? "font-sans text-base font-semibold" : words[state];
  const paint = useNativeVariable(state === "primary" || state === "urgent" ? "--rs-surface" : "--rs-accent");
  const color = typeof paint === "string" ? paint : undefined;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
    accessibilityState={{ disabled, expanded, selected: pressed }} onPress={onPress} className={actions[state]}>
    <View className="flex-row items-center justify-center gap-2">
      {Icon && <Icon accessible={false} color={color} />}
      {bone ? <View className={state === "disclosure" || start ? "flex-1" : long ? "flex-1 items-center" : "shrink"}>
        {long && <Bone size="full" type={type} />}<Bone size={bone} type={type} />
      </View> :
        <Text className={start ? "flex-1 text-start font-sans text-base font-medium text-fg" : words[state]}>{label}</Text>}
      {pressed && !Icon && <Check accessible={false} color={color} />}
      {expanded !== undefined && <DisclosureIcon expanded={expanded} />}
    </View>
  </Pressable>;
}

export function Field({ label, value, onChange, maxLength, error, secret, readOnly, passwordLocale, inputMode }: FieldProps) {
  const [focused, focus] = useState(false);
  const [visible, reveal] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  const tint = useNativeVariable(visible ? "--rs-accent" : "--rs-fg-muted");
  const lifted = focused || value.length > 0;
  return (
    <View className="gap-2 pbs-2">
      <View className={error
        ? "relative min-block-14 flex-row items-center rounded-xl border border-severity-critical bg-field"
        : focused ? "relative min-block-14 flex-row items-center rounded-xl border border-accent bg-field"
          : "relative min-block-14 flex-row items-center rounded-xl border border-field-edge bg-field"}>
        <TextInput inputMode={inputMode} readOnly={readOnly} accessibilityLabel={label} accessibilityHint={error} maxLength={maxLength}
          onFocus={() => { focus(true); }} onBlur={() => { focus(false); }}
          value={value} onChangeText={onChange} secureTextEntry={secret && !visible}
          className="min-block-14 flex-1 px-4 py-3 font-sans text-base text-fg" />
        {secret && passwordLocale && <Pressable accessibilityRole="button"
          accessibilityLabel={passwordLocale.t(visible ? "hidePassword" : "showPassword")}
          onPress={() => { reveal(!visible); }}
          className="min-block-14 min-inline-14 items-center justify-center rounded-full active:opacity-60 motion-safe:transition-transform motion-safe:active:scale-90">
          <Icon color={typeof tint === "string" ? tint : undefined} />
        </Pressable>}
        <View pointerEvents="none" className={lifted
          ? "absolute start-3 max-inline-11/12 -translate-y-7 rounded-md bg-field px-1 motion-safe:transition-transform motion-safe:duration-200"
          : "absolute start-3 max-inline-11/12 translate-y-0 rounded-md bg-field px-1 motion-safe:transition-transform motion-safe:duration-200"}>
          <Text accessible={false} numberOfLines={1} className={focused
            ? "font-sans text-sm font-medium text-accent"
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
      <Action icon={RefreshCw} label={locale.t("retry")} onPress={retry} />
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

type Motif = "relief" | "signals" | "routes" | "reports";
export const PanelScene = createContext<{
  identity: ReactNode; dial: ReactNode; toolbar: ReactNode; decorations: Record<Motif, ReactNode>;
} | null>(null);

export function FieldPanel({ children, tone = "standard", motif = "relief" }: {
  children: ReactNode; tone?: "standard" | "critical" | "identity"; motif?: Motif;
}) {
  const scene = useContext(PanelScene);
  const illustration = tone === "critical" ? "signals" : motif;
  if (tone === "identity") return <View className={scene ? "relative overflow-hidden rounded-xl" : "relative overflow-hidden rounded-xl border border-border bg-glass"}>
    {scene?.identity}
    <View className="gap-3 p-4">{children}</View>
  </View>;
  return <View className={tone === "critical"
    ? "relative overflow-hidden rounded-xl border border-severity-critical bg-surface-raised"
    : "relative overflow-hidden rounded-xl border border-border bg-surface-raised"}>
    {scene?.decorations[illustration]}
    <View className="gap-3 px-4 py-3">{children}</View>
  </View>;
}

function PhoneAction(props: ActionProps) {
  return <Action {...props} icon={MessageSquareText} />;
}
function VerifyAction(props: ActionProps) {
  return <Action {...props} icon={ShieldCheck} />;
}

export function PhoneProof(props: Omit<Parameters<typeof PhoneForm>[0], "Action" | "Field" | "wrap">) {
  return <PhoneForm {...props} Action={props.sent ? VerifyAction : PhoneAction} Field={Field} />;
}

export * from "./citizen-fields";

export * from "./profile";
export { Bone, Skeleton, SkeletonPreferences, Slab, times, type BoneSize } from "./native-skeleton";
