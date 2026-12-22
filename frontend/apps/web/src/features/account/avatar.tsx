import { useSyncExternalStore } from "react";
import type { Profile } from "@rescuevision/api";
import { initials, Picture } from "@rescuevision/ui";

const key = (actor: string) => "rescuevision.portrait." + actor;
const changed = "rescuevision:portrait";
function listen(listener: () => void) {
  window.addEventListener(changed, listener);
  return () => { window.removeEventListener(changed, listener); };
}

export function usePortrait(actor: string) {
  return useSyncExternalStore(listen, () => {
    try {
      const value = sessionStorage.getItem(key(actor));
      if (value && value.length < 256 * 1024 && /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(value)) return value;
    } catch {
      // Storage can be unavailable in private browsing. The picker reports failed writes.
      return null;
    }
    return null;
  });
}

export function storePortrait(actor: string, photo?: string) {
  if (photo) sessionStorage.setItem(key(actor), photo);
  else sessionStorage.removeItem(key(actor));
  window.dispatchEvent(new Event(changed));
}

export function Avatar({ user, large }: { user: Profile; large?: boolean }) {
  const src = usePortrait(user.id);
  return <span aria-hidden className={large
    ? "grid block-24 inline-24 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-gold bg-surface text-3xl font-semibold text-gold shadow-action"
    : "grid block-10 inline-10 shrink-0 place-items-center overflow-hidden rounded-full border border-gold/60 bg-surface text-sm font-semibold text-gold"}>
    {src ? <Picture src={src} alt="" className="block-full inline-full object-cover" /> : initials(user.full_name)}
  </span>;
}
