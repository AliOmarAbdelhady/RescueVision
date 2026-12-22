import { createContext, useContext, type ComponentType, type PropsWithChildren } from "react";
import { Text, View } from "react-native";

interface Preferences {
  reduced: boolean;
  opaque: boolean;
  rtl: boolean;
  Effect?: ComponentType<PropsWithChildren<{ fill?: boolean }>>;
}

export const SkeletonPreferences = createContext<Preferences>({ reduced: true, opaque: true, rtl: false });
export type FieldShape = "citizen" | "citizenDemo" | "record" | "mission" | "demo" | "form" | "map" | "overlay" | "line" | "action" | "history";

export function Skeleton({ label, shape = "record", silent, hint }: { label: string; hint?: string; shape?: FieldShape; silent?: boolean }) {
  const { opaque, Effect } = useContext(SkeletonPreferences);
  const tone = opaque ? "border border-fg-muted bg-surface-raised" : "border border-fg-muted/20 bg-fg-muted/15";
  const field = <View className={"min-block-14 rounded-lg " + tone} />;
  const line = <View className={"block-5 inline-1/2 rounded-md " + tone} />;
  const note = <View className={"block-4 inline-3/4 rounded-md " + tone} />;
  const input = <View className="pbs-2">
    <View className={"rounded-xl " + tone}><View className="min-block-14" /></View>
  </View>;
  const help = hint ? <View className="relative">
    <Text className="font-sans text-base opacity-0">{hint}</Text>
    <View className={"absolute inset-0 rounded-md " + tone} />
  </View> : note;
  function layout() {
    switch (shape) {
      case "line": return line;
      case "overlay": return <View className={"block-full inline-full " + tone} />;
      case "map": return <View className={"block-96 rounded-lg " + tone} />;
      case "citizen": case "citizenDemo": return <View className="gap-3">
        <View className={"min-block-9 inline-3/4 rounded-md " + tone} />
        {shape === "citizenDemo" ? help : input}{field}{field}{field}
      </View>;
      case "demo": case "form": return <View className="gap-5 p-1">
        <View className={"block-1 inline-8 rounded-full " + tone} />
        <View className={"min-block-9 inline-3/4 rounded-md " + tone} />
        {shape === "demo" ? <View className="gap-3">{help}{field}{field}{field}{field}</View> : <>
          {input}{input}
          {field}{field}
        </>}
      </View>;
      case "mission": return <View className="gap-3">{field}
        <View className="flex-row items-center justify-between">{line}<View className="relative inline-24 py-1">
          <View className="block-5" />
          <View className={"absolute inset-0 rounded-lg " + tone} />
        </View></View>
      </View>;
      case "action": return field;
      case "history": return <View className="gap-2">{line}{note}{note}</View>;
      case "record": return <View className="gap-3">{field}{line}{note}</View>;
    }
  }
  return <View accessible={!silent} accessibilityLabel={silent ? undefined : label} accessibilityLiveRegion={silent ? "none" : "polite"}
    pointerEvents="none" className={shape === "overlay" ? "absolute inset-0" : "min-inline-0"}>
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className={shape === "overlay" ? "flex-1 overflow-hidden" : "overflow-hidden"}>
      {Effect ? <Effect fill={shape === "overlay"}>{layout()}</Effect> : layout()}
    </View>
  </View>;
}
