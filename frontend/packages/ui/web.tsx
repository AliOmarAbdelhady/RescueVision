import { PhoneForm } from "./phone";
import { Boundary, freshness, type BoundaryProps } from "./shared";
import { Action, Field } from "./controls";

export { Bearing } from "./bearing";
export { Action, Field, FileField, FilesField } from "./controls";

export function RecoveryBoundary(props: BoundaryProps) {
  const { locale, updatedAt } = props;
  return <Boundary {...props} fallback={(retry) => (
    <section className="grid min-inline-0 justify-items-start gap-3 rounded-lg border border-border bg-surface-raised p-5 text-fg" dir={locale.dir}>
      <p className="font-semibold text-severity-critical" role="alert">{locale.t("failure")}</p>
      <p className="text-sm text-fg-muted">{freshness(locale, updatedAt)}</p>
      <Action label={locale.t("retry")} onPress={retry} />
    </section>
  )} />;
}
export { Command, Invalid, type Failure, type Input } from "./command";

export function PhoneProof(props: Omit<Parameters<typeof PhoneForm>[0], "Action" | "Field" | "wrap">) {
  return <PhoneForm {...props} Action={Action} Field={Field} wrap={(content, confirm) =>
    <form className="grid min-inline-0 gap-5" onSubmit={event => { event.preventDefault(); confirm(); }}>
      {content}
    </form>} />;
}

export * from "./citizen-fields";
