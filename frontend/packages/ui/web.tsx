import { Boundary, freshness, type BoundaryProps } from "./shared";
import { Action } from "./controls";

export { Action, Field, FileField } from "./controls";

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
