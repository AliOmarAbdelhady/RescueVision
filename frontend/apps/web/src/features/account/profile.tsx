import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Building2, Camera, Mail, ShieldCheck, ShieldOff, Trash2 } from "lucide-react";
import type { Profile } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, portraitBytes, portraitTypes, validatePortrait } from "@rescuevision/ui";
import { roleLabel } from "../common";
import { Avatar, storePortrait, usePortrait } from "./avatar";

interface Props { user: Profile; locale: ReturnType<typeof language>; disabled: boolean }

// Re-encode the square crop without EXIF, camera or location metadata.
async function thumbnail(file: File) {
  if (file.size < 1 || file.size > portraitBytes || !portraitTypes.includes(file.type)) throw new RangeError("portrait");
  validatePortrait(new Uint8Array(await file.arrayBuffer()), file.type);
  const image = await createImageBitmap(file).catch(() => { throw new RangeError("portrait"); });
  try {
    const size = Math.min(image.width, image.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    context.drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.86);
  } finally {
    image.close();
  }
}

function PortraitControls({ user, locale: { t }, disabled }: Props) {
  const photo = usePortrait(user.id);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState<"profilePhotoInvalid" | "profilePhotoFailed">();
  const [note, announce] = useState<"profileSavedPhoto" | "profileRemovedPhoto">();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  function change(file?: File) {
    setBusy(true);
    fail(undefined);
    announce(undefined);
    (file ? thumbnail(file) : Promise.resolve(undefined)).then(next => {
      if (!mounted.current) return;
      storePortrait(user.id, next);
      announce(next ? "profileSavedPhoto" : "profileRemovedPhoto");
    }).catch((reason: unknown) => {
      fail(reason instanceof RangeError ? "profilePhotoInvalid" : "profilePhotoFailed");
    }).finally(() => { setBusy(false); });
  }
  return <div className="grid gap-2 sm:max-inline-64">
    <div className="flex flex-wrap gap-2">
      <input hidden ref={input} type="file" accept={portraitTypes.join(",")} aria-label={t("profilePhoto")}
        disabled={disabled || busy} onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) change(file);
        }} />
      <Action icon={Camera} variant="secondary" label={t(busy ? "loading" : photo ? "profileReplace" : "profileChoose")}
        disabled={disabled || busy} onPress={() => { input.current?.click(); }} />
      {photo && <Action icon={Trash2} variant="secondary" destructive disabled={disabled || busy}
        label={t("profileRemove")} onPress={() => { change(); }} />}
    </div>
    <p className="text-sm text-fg-muted">{t("profileSessionWeb")}</p>
    {error && <p className="text-sm" role="alert">{t(error)}</p>}
    {note && <p role="status" className="text-sm">{t(note)}</p>}
  </div>;
}

export default function ProfileHeader({ user, locale, disabled }: Props) {
  const { t } = locale;
  const Shield = user.mfa_enabled ? ShieldCheck : ShieldOff;
  return <div className="col-span-full grid min-inline-0 gap-5">
    <a href="#workspace" className="inline-flex min-block-11 items-center justify-self-start gap-2 rounded-lg text-sm font-semibold text-accent hover:underline">
      <ArrowLeft aria-hidden className="block-4 inline-4 rtl:rotate-180" />{t("profileReturn")}
    </a>
    <div className="flex min-inline-0 flex-col items-start gap-5 sm:flex-row sm:flex-wrap sm:items-center">
      <Avatar user={user} large />
      <div className="grid min-inline-0 gap-2 sm:grow sm:basis-80">
        <bdi className="text-2xl font-semibold tracking-tight">{user.full_name}</bdi>
        <div className="flex min-inline-0 flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <span className="font-semibold text-gold">{roleLabel(t, user.role_code)}</span>
          {user.agency && <span className="inline-flex min-inline-0 items-center gap-2">
            <Building2 aria-hidden className="block-4 inline-4 shrink-0 text-fg-muted" /><bdi>{user.agency.name}</bdi>
          </span>}
          <span className="inline-flex min-inline-0 items-center gap-2">
            <Mail aria-hidden className="block-4 inline-4 shrink-0 text-fg-muted" /><bdi>{user.email}</bdi>
          </span>
        </div>
        <span className="flex items-center gap-2 text-sm text-fg-muted">
          <Shield aria-hidden className="block-4 inline-4 shrink-0" />{t(user.mfa_enabled ? "profileMfaOn" : "profileMfaOff")}
        </span>
      </div>
      <PortraitControls user={user} locale={locale} disabled={disabled} />
    </div>
  </div>;
}
