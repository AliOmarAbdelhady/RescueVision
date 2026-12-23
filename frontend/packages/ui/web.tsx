import { MessageSquareText, RefreshCw, ShieldCheck } from "lucide-react";
import { PhoneForm } from "./phone";
import { Boundary, freshness, type ActionProps, type BoundaryProps } from "./shared";
import { Action, Field } from "./controls";

export { Bearing } from "./bearing";
export { Action, Field, FileField, FilesField, Select, Toggle } from "./controls";

export function RecoveryBoundary(props: BoundaryProps) {
  const { locale, updatedAt } = props;
  return <Boundary {...props} fallback={(retry) => (
    <section className="grid min-inline-0 justify-items-start gap-3 rounded-lg border border-border bg-surface-raised p-5 text-fg" dir={locale.dir}>
      <p className="font-semibold text-severity-critical" role="alert">{locale.t("failure")}</p>
      <p className="text-sm text-fg-muted">{freshness(locale, updatedAt)}</p>
      <Action icon={RefreshCw} label={locale.t("retry")} onPress={retry} />
    </section>
  )} />;
}
export { Command, Invalid, type Failure, type Input } from "./command";

function PhoneAction(props: ActionProps) {
  return <Action {...props} icon={MessageSquareText} />;
}
function VerifyAction(props: ActionProps) {
  return <Action {...props} icon={ShieldCheck} />;
}

export function PhoneProof(props: Omit<Parameters<typeof PhoneForm>[0], "Action" | "Field" | "wrap">) {
  return <PhoneForm {...props} Action={props.sent ? VerifyAction : PhoneAction} Field={Field} wrap={(content, confirm) =>
    <form className="grid min-inline-0 gap-5" onSubmit={event => { event.preventDefault(); confirm(); }}>
      {content}
    </form>} />;
}

export * from "./citizen-fields";

export * from "./profile";
export { Bone, Picture, PreviewImage, Scene, Skeleton, Slab, times, type BoneSize } from "./skeleton";
