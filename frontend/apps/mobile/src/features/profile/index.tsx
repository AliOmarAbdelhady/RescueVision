import { Skeleton, Slab } from "@rescuevision/ui/native";
import { useForm } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Image, Text, View } from "react-native";
import { Camera, Save, ShieldCheck, ShieldOff, Trash2, UserRound } from "lucide-react-native";
import { account, ApiError, type Profile, type StaffSession } from "@rescuevision/api";
import { roleLabel, type language } from "@rescuevision/i18n";
import {
  Action, contactChange, contactChecks, contactFields, contactLimits, Field, FieldPanel, initials, phoneDigits, SectionHeading,
} from "@rescuevision/ui/native";
import { choosePhoto, clearProfilePhoto, readPhoto } from "./photo";

export { clearProfilePhoto };

interface Props {
  session: Pick<StaffSession, "client">;
  user: Profile;
  locale: ReturnType<typeof language>;
  complete: (profile: Profile) => void;
  lock?: (busy: boolean) => void;
}

function portrait(actor: string) {
  return {
    queryKey: ["local-portrait", actor],
    queryFn: () => readPhoto(actor),
    retry: false,
    staleTime: Infinity,
    networkMode: "always",
  } as const;
}

export function ProfileAvatar({ user, large, locale }: { locale: Props["locale"]; user: Profile; large?: boolean }) {
  const { data, isLoading } = useQuery(portrait(user.id));
  const [image, settle] = useState<{ uri: string; failed: boolean }>();
  const available = data && !(image?.uri === data && image.failed);
  return <View accessible={false} className={large
    ? "block-24 inline-24 items-center justify-center overflow-hidden rounded-full border-2 border-gold bg-surface"
    : "block-12 inline-12 items-center justify-center overflow-hidden rounded-full border border-gold/70 bg-surface"}>
    {data && available ? <Image accessible={false} source={{ uri: data }} resizeMode="cover" resizeMethod="resize"
      onLoad={() => { settle({ uri: data, failed: false }); }} onError={() => { settle({ uri: data, failed: true }); }}
      className="block-full inline-full" /> : isLoading ? null :
      <Text accessible={false} numberOfLines={1} adjustsFontSizeToFit className={large
        ? "font-sans text-3xl font-bold text-gold" : "font-sans text-base font-bold text-gold"}>{initials(user.full_name)}</Text>}
    {(isLoading || (data && data !== image?.uri)) && <Skeleton fill silent label={locale.t("loading")}><Slab className="flex-1" /></Skeleton>}
  </View>;
}

export function ProfileEditor({ session, user, locale, complete, lock }: Props) {
  const { t } = locale;
  const photo = useQuery(portrait(user.id));
  const [busy, wait] = useState<"photo" | "save">();
  const [error, fail] = useState<ApiError>();
  const [photoError, reject] = useState<"profilePhotoInvalid" | "profilePhotoFailed">();
  const [note, announce] = useState<"done" | "profileSavedPhoto" | "profileRemovedPhoto">();
  const form = useForm({
    defaultValues: { full_name: user.full_name, phone: user.phone ?? "" },
    onSubmit: async ({ value }) => {
      if (busy) return;
      wait("save");
      lock?.(true);
      fail(undefined);
      announce(undefined);
      try {
        const updated = await account(session.client).update(contactChange(value));
        if (updated?.id !== user.id) throw new ApiError(401, "unauthenticated");
        form.reset({ full_name: updated.full_name, phone: updated.phone ?? "" });
        announce("done");
        complete(updated);
      } catch (failure) {
        fail(failure instanceof ApiError ? failure : new ApiError(0));
      } finally {
        wait(undefined);
        lock?.(false);
      }
    },
  });
  function changePhoto(remove: boolean) {
    if (busy) return;
    wait("photo");
    lock?.(true);
    announce(undefined);
    reject(undefined);
    const change = remove ? clearProfilePhoto(user.id).then(() => true) : choosePhoto(user.id);
    change.then(async changed => {
      if (!changed) return;
      await photo.refetch({ throwOnError: true });
      announce(remove ? "profileRemovedPhoto" : "profileSavedPhoto");
    }).catch((reason: unknown) => {
      reject(reason instanceof RangeError ? "profilePhotoInvalid" : "profilePhotoFailed");
    }).finally(() => {
      wait(undefined);
      lock?.(false);
    });
  }
  return <View className="gap-4">
    <FieldPanel tone="identity">
      <View className="flex-row flex-wrap items-center gap-4">
        <ProfileAvatar locale={locale} user={user} large />
        <View className="flex-1 gap-1">
          <Text className="font-sans text-xl font-semibold text-fg">{user.full_name}</Text>
          <Text className="font-sans text-base font-semibold text-gold">{roleLabel(t, user.role_code)}</Text>
          {user.agency && <Text className="font-sans text-sm text-fg">{user.agency.name}</Text>}
        </View>
      </View>
      <Text selectable className="font-sans text-base text-fg">{user.email}</Text>
      <View className="flex-row flex-wrap items-center gap-2">
        <Action icon={Camera} variant="secondary" label={t(busy === "photo" ? "loading" : photo.data ? "profileReplace" : "profileChoose")}
          disabled={Boolean(busy) || photo.isPending} onPress={() => { changePhoto(false); }} />
        {(photo.data ?? photo.isError) && <Action icon={Trash2} variant="quiet" label={t("profileRemove")} disabled={!!busy} onPress={() => { changePhoto(true); }} />}
      </View>
      <Text className="font-sans text-sm text-fg-muted">{t("profileSessionNative")}</Text>
      {(photoError ?? photo.isError) && <Text accessibilityRole="alert" className="font-sans text-sm text-severity-high">
        {t(photoError ?? "profilePhotoFailed")}
      </Text>}
      {note && note !== "done" && <Text accessibilityLiveRegion="polite" className="font-sans text-sm text-status-ok">{t(note)}</Text>}
    </FieldPanel>
    <FieldPanel motif="reports">
      <SectionHeading label={t("edit")} icon={UserRound} />
      {contactFields.map(name => <form.Field key={name} name={name}
        validators={{ onSubmit: ({ value }) => contactChecks[name].safeParse(value).success ? undefined : t("invalidField") }}>
        {field => <Field label={t(name)} maxLength={contactLimits[name]} value={field.state.value}
          inputMode={name === "phone" ? "tel" : undefined} readOnly={!!busy}
          onChange={value => { fail(undefined); announce(undefined); field.handleChange(name === "phone" ? phoneDigits(value) : value); }}
          error={field.state.meta.errors.length || error?.validationFor(contactFields).fields.has(name) ? t("invalidField") : undefined} />}
      </form.Field>)}
      {error && <Text accessibilityRole="alert" className="font-sans text-base text-severity-high">{t(error.key)}</Text>}
      {note === "done" && <Text accessibilityLiveRegion="polite" className="font-sans text-base text-status-ok">{t(note)}</Text>}
      <Action label={t(busy === "save" ? "loading" : "save")} icon={Save} disabled={!!busy}
        onPress={() => { form.handleSubmit().catch(() => { fail(new ApiError(0)); }); }} />
    </FieldPanel>
    <FieldPanel motif="signals">
      <SectionHeading label={t("profileSecurity")} icon={user.mfa_enabled ? ShieldCheck : ShieldOff} />
      <Text className="font-sans text-base text-fg-muted">{t(user.mfa_enabled ? "profileMfaOn" : "profileMfaOff")}</Text>
    </FieldPanel>
  </View>;
}
