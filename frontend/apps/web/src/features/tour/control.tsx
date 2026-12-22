import type { LucideIcon } from "lucide-react";

// One picture button for the film and the slides. Its name shows on hover and is read aloud.
export function Control({ icon: Icon, label, onPress, ...rest }: {
  icon: LucideIcon; label: string; onPress: () => void; disabled?: boolean; "aria-expanded"?: boolean;
}) {
  return <button type="button" aria-label={label} title={label} onClick={onPress} {...rest}
    className="grid block-11 inline-11 shrink-0 place-items-center rounded-full enabled:hover:bg-accent/20 focus-visible:bg-accent/20 disabled:opacity-40">
    <Icon aria-hidden className="block-6 inline-6" />
  </button>;
}
