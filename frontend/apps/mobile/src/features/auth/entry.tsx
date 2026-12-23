import { ClipboardList, History, Languages, LifeBuoy, LogIn, LogOut, MapPinned, RefreshCw, ShieldCheck, Siren, UserRound, Users } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import type { language } from "@rescuevision/i18n";
import { Bone, Field, FieldPanel, PhoneProof, SectionHeading, Skeleton, Slab, times } from "@rescuevision/ui/native";
import { Known } from "../ghosts";
import { demoBuild, type Credentials } from "../services";
import { StatusGhost } from "../status";
import { DemoCrew } from "./demo";
import { FieldNavigation } from "./field-navigation";

type Locale = ReturnType<typeof language>;
interface Props { locale: Locale; signed?: boolean }

const idle = () => undefined;
const nothing = () => Promise.resolve();
const seen = new WeakMap<Credentials, boolean>();

// Which screen is about to open: the entry form, or the work of the person who is signed in on this device.
export function useSigned(store?: Credentials) {
  const [signed, set] = useState(() => store ? seen.get(store) : false);
  useEffect(() => {
    if (!store) return;
    let active = true;
    store.signed().catch(() => false).then(value => {
      seen.set(store, value);
      if (active) set(value);
    }).catch(() => { if (active) set(false); });
    return () => { active = false; };
  }, [store]);
  return signed;
}

function Card({ children, locale }: { children: ReactNode; locale: Locale }) {
  return <View className="mx-5 my-10"><FieldPanel tone="identity"><Skeleton label={locale.t("loading")}>{children}</Skeleton></FieldPanel></View>;
}

function Work({ locale }: { locale: Locale }) {
  const { t } = locale;
  return <Skeleton label={t("loading")}>
    <FieldNavigation locale={locale} sos cases jump={idle} />
    <View className="gap-4 px-4 py-4">
      <FieldPanel tone="identity">
        <View className="gap-2 border-be border-border pbe-2">
          <View className="flex-row items-center gap-3">
            <Slab className="block-12 inline-12 rounded-full" />
            <View className="flex-1 gap-1"><Bone size="lg" type="font-sans text-xl" /><Bone size="lg" type="font-sans text-sm" /></View>
            <Slab className="min-block-14 min-inline-14 rounded-full" />
          </View>
          <View className="flex-row flex-wrap items-center justify-between"><Known icon={RefreshCw} quiet label={t("refresh")} /></View>
        </View>
        <View className="flex-row items-center justify-end gap-2">
          <View className="flex-1"><Bone size="md" type="font-sans text-sm" /></View>
          <Known icon={LogOut} label={t("logout")} />
        </View>
      </FieldPanel>
      <FieldPanel tone="critical">
        <SectionHeading icon={Siren} label={t("sosAlerts")} />
        <Known icon={RefreshCw} label={t("sosSync")} />
      </FieldPanel>
      <FieldPanel motif="routes">
        <Text className="font-sans text-base font-medium text-fg">{t("positionChoose")}</Text>
        <StatusGhost locale={locale} />
        {times(2, index => <Known key={index} icon={MapPinned} start long bone="sm" />)}
      </FieldPanel>
      <FieldPanel motif="signals"><Known icon={Users} closed label={t("myCases")} /></FieldPanel>
      <FieldPanel motif="routes">
        <SectionHeading icon={ClipboardList} label={t("myMissions")} />
        <StatusGhost locale={locale} />
      </FieldPanel>
    </View>
  </Skeleton>;
}

export function StaffGhost({ locale, signed }: Props) {
  const { t } = locale;
  if (signed === undefined) return null;
  if (signed) return <Work locale={locale} />;
  return <Card locale={locale}><View className="gap-5 p-1">
    <View className="block-1 inline-8 rounded-full bg-gold" />
    <Text className="font-sans text-3xl font-semibold text-fg">{t(demoBuild ? "demoTitle" : "staffEntry")}</Text>
    {demoBuild ? <DemoCrew locale={locale} enter={nothing} /> : <>
      <Field label={t("email")} value="" maxLength={254} onChange={idle} />
      <Field label={t("password")} value="" secret passwordLocale={locale} maxLength={128} onChange={idle} />
      <Known icon={LogIn} primary label={t("login")} />
      <Known icon={UserRound} label={t("citizenEntry")} />
    </>}
  </View></Card>;
}

export function CitizenGhost({ locale, signed }: Props) {
  const { t } = locale;
  if (signed === undefined) return null;
  return <Card locale={locale}><View className="gap-4 p-1">
    <View className="block-1 inline-8 rounded-full bg-gold" />
    <Text className="font-sans text-3xl font-semibold text-fg">{t(signed ? "citizenProfile" : "citizenEntry")}</Text>
    {signed ? <>
      <Bone size="md" />
      <Known icon={LifeBuoy} primary label={t("helpStart")} />
      <Known icon={History} label={t("citizenRequests")} />
      <View className="flex-row flex-wrap items-center justify-between">
        <Known icon={Languages} quiet label={t("language")} />
        <Known icon={RefreshCw} quiet label={t("refresh")} />
        <Known icon={LogOut} label={t("logout")} />
      </View>
    </> : <>
      {demoBuild ? <>
        <Text className="font-sans text-base text-fg-muted">{t("demoCitizenHint")}</Text>
        <Known icon={LifeBuoy} primary label={t("demoCitizenStart")} />
      </> : <PhoneProof locale={locale} sent={false} busy={false} invalid={false} fail={idle} submit={nothing} />}
      <Known icon={Languages} label={t("language")} />
      <Known icon={ShieldCheck} label={t(demoBuild ? "demoTitle" : "staffEntry")} />
    </>}
  </View></Card>;
}
