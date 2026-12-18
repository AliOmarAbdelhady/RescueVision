import { Component, type ReactNode } from "react";
import type { language } from "@rescuevision/i18n";

export type Locale = ReturnType<typeof language>;
export interface ActionProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: "primary" | "secondary";
}
export interface FieldProps {
  readOnly?: boolean;
  inputMode?: "tel" | "numeric";
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  error?: string;
  secret?: boolean;
  passwordLocale?: Locale;
}
export interface BoundaryProps {
  children: ReactNode;
  locale: Locale;
  updatedAt?: number;
}
interface Recovery extends BoundaryProps {
  fallback: (retry: () => void) => ReactNode;
}

export class Boundary extends Component<Recovery> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed
      ? this.props.fallback(() => { this.setState({ failed: false }); })
      : this.props.children;
  }
}

export function freshness(locale: Locale, updatedAt?: number) {
  if (updatedAt === undefined) return locale.t("neverUpdated");
  const time = new Intl.DateTimeFormat(locale.locale, {
    dateStyle: "short", timeStyle: "short",
  }).format(updatedAt);
  return locale.t("lastUpdated").replace("{time}", time);
}
