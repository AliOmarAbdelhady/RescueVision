import { createContext, useContext, useEffect, useState, type ComponentType, type PropsWithChildren, type ReactNode } from "react";
import { Text, View } from "react-native";

// One-off motion. The app shell owns the animation runtime; without it the parts are simply there.
export interface MotionProps { moment?: "rise" | "wave" | "open"; leave?: "through" | "fade"; className?: string }

interface Preferences {
  reduced: boolean;
  opaque: boolean;
  rtl: boolean;
  Effect?: ComponentType<PropsWithChildren<{ fill?: boolean; continued?: boolean }>>;
  Motion?: ComponentType<PropsWithChildren<MotionProps>>;
}

export const SkeletonPreferences = createContext<Preferences>({ reduced: true, opaque: true, rtl: false });

const lengths = {
  xs: "inline-8", sm: "inline-16", md: "inline-28", lg: "inline-44", xl: "inline-60", full: "inline-full",
} as const;
export type BoneSize = keyof typeof lengths;

export function times<T>(count: number, item: (index: number) => T) { return Array.from({ length: count }, (_, index) => item(index)); }

// Missing words. The bar sits inside one real line of the text it stands for, so the row keeps its height.
export function Bone({ size = "md", type = "font-sans text-base" }: { size?: BoneSize; type?: string }) {
  const { opaque } = useContext(SkeletonPreferences);
  return <View className={"relative max-inline-full " + lengths[size]}>
    <Text className={type + " opacity-0"}>{" "}</Text>
    <View className={opaque ? "absolute inset-x-0 inset-y-1 rounded-md bg-fg-muted/70" : "absolute inset-x-0 inset-y-1 rounded-md bg-fg-muted/40"} />
  </View>;
}

// A missing picture, chip or face. The caller gives its size and shape.
export function Slab({ className, children }: { className: string; children?: ReactNode }) {
  const { opaque } = useContext(SkeletonPreferences);
  return <View className={className + (opaque ? " bg-fg-muted/40" : " bg-fg-muted/25")}>{children}</View>;
}

// Two waits in a row are one wait: the second continues without a new fade.
let left = 0;

// Use the parts of the real screen inside, with a Bone or a Slab only where something is not known yet.
export function Skeleton({ label, silent, fill, children }: { label: string; silent?: boolean; fill?: boolean; children: ReactNode }) {
  const { Effect } = useContext(SkeletonPreferences);
  const [continued] = useState(() => Date.now() - left < 120);
  useEffect(() => () => { left = Date.now(); }, []);
  return <View accessible={!silent} accessibilityLabel={silent ? undefined : label} accessibilityLiveRegion={silent ? "none" : "polite"}
    pointerEvents="none" className={fill ? "absolute inset-0" : "min-inline-0"}>
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className={fill ? "flex-1 overflow-hidden" : "overflow-hidden"}>
      {Effect ? <Effect fill={fill} continued={continued}>{children}</Effect> : children}
    </View>
  </View>;
}
