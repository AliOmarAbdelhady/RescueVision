import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ClipboardList, LogOut, RefreshCw, X, LifeBuoy, ShieldCheck } from "lucide-react";
import { ApiError, citizenSession, demoSession, servedRoot, intent, type CitizenProfile, type CitizenSession } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Skeleton, Bearing, Action, PhoneProof, RecoveryBoundary } from "@rescuevision/ui";
import { Help } from "./help";
import { RequestHistory } from "./history";

type Locale = ReturnType<typeof language>;
type Verify = Awaited<ReturnType<CitizenSession["request"]>>;

// The citizen API issues a bearer only. Keep it inside the gateway for this page
// lifetime. Never persist it, send staff cookies, or share the staff query cache.
function browserCitizen() {
  let proof: string | undefined;
  return citizenSession(location.origin + servedRoot(), {
    read: () => Promise.resolve(null),
    write: () => { proof = crypto.randomUUID(); return Promise.resolve(); },
    remove: () => { proof = undefined; return Promise.resolve(); },
    proof: () => proof,
  });
}

function Services({ session, locale, profile, logout, busy }: {
  session: CitizenSession; locale: Locale; profile: CitizenProfile; logout: () => void; busy: boolean;
}) {
  const { t } = locale;
  const [cache] = useState(() => new QueryClient());
  const [api] = useState(() => session.requests());
  const [submission] = useState(() => intent());
  const [screen, select] = useState<"help" | "history">();
  useEffect(() => () => { cache.clear(); }, [cache]);
  const child = { api, locale, close: () => { select(undefined); } };
  return <QueryClientProvider client={cache}>
    <section data-services="" className="grid min-inline-0 gap-5">
      <div data-identity="" className="flex flex-wrap items-center gap-3">
        <Bearing />
        <div className="me-auto grid gap-2">
          <h2 className="text-2xl font-semibold">{t("citizenProfile")}</h2>
          <p className="flex items-center gap-2 text-sm text-fg-muted">
            {profile.phone_verified_at && <ShieldCheck aria-hidden className="block-5 inline-5 text-accent" />}
            {t(profile.phone_verified_at ? "citizenVerified" : "citizenUnverified")}
          </p>
        </div>
        <Action icon={LogOut} variant="secondary" label={t("logout")} disabled={busy} onPress={logout} />
      </div>
      <RecoveryBoundary locale={locale}>
        {screen === "help" ? <Help {...child} submission={submission} /> :
          screen === "history" ? <RequestHistory {...child} /> :
          <div data-panel="" className="grid gap-3 sm:grid-cols-2">
            <Action icon={LifeBuoy} label={t("helpStart")} disabled={busy} onPress={() => { select("help"); }} />
            <Action icon={ClipboardList} variant="secondary" disabled={busy} label={t("citizenRequests")} onPress={() => { select("history"); }} />
          </div>}
      </RecoveryBoundary>
    </section>
  </QueryClientProvider>;
}

export default function Citizen({ demo, locale, leave }: { demo?: boolean; locale: Locale; leave: () => void }) {
  const { t } = locale;
  const [session] = useState(browserCitizen);
  const [profile, show] = useState<CitizenProfile>();
  const [verify, challenge] = useState<Verify>();
  const [busy, lock] = useState(false);
  const [error, report] = useState<ApiError>();
  const [logoutFailed, warn] = useState(false);
  function fail(reason: unknown) {
    report(reason instanceof ApiError ? reason : new ApiError(0));
  }
  async function submit(text?: string) {
    if (busy) return;
    lock(true);
    report(undefined);
    warn(false);
    try {
      if (text === undefined) show(await session.profile());
      else if (verify) show(await verify(text));
      else {
        const next = await session.request(text, locale.locale);
        challenge(() => next);
        return;
      }
      challenge(undefined);
    } catch (reason) {
      if (session.expiresAt() || text === undefined) challenge(undefined);
      fail(reason);
    } finally { lock(false); }
  }
  // Nobody receives a text message in the demo: each visitor becomes a new fictional citizen.
  const [opening, setOpening] = useState(demo);
  async function borrow() {
    if (busy) return;
    lock(true);
    setOpening(true);
    report(undefined);
    try { show(await session.adopt(await demoSession(location.origin + servedRoot(), "citizen", "WEB"))); }
    catch (reason) { fail(reason); }
    finally { lock(false); setOpening(false); }
  }
  // The visitor already chose the citizen on the page before, so do not ask again.
  const arrived = useRef(false);
  const arrive = useEffectEvent(() => { borrow().catch(fail); });
  useEffect(() => {
    if (!demo || arrived.current) return;
    arrived.current = true;
    arrive();
  }, [demo]);
  function logout() {
    lock(true);
    show(undefined);
    challenge(undefined);
    report(undefined);
    session.logout().catch(() => { warn(true); }).finally(() => { lock(false); }).catch(fail);
  }
  const expiry = session.expiresAt();
  useEffect(() => {
    if (!expiry) return;
    const end = Date.parse(expiry);
    function check() {
      if (Date.now() < end) return;
      show(undefined);
      report(new ApiError(401, "unauthenticated"));
      session.logout().catch(fail);
    }
    const timer = setTimeout(check, Math.max(0, end - Date.now()));
    document.addEventListener("visibilitychange", check);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", check); };
  }, [session, expiry]);
  if (profile) return <Services {...{ session, locale, profile, logout, busy }} />;
  return <section data-access="" className="grid min-inline-0 gap-5">
    <h2 className="flex items-center gap-3 text-3xl font-semibold tracking-tight">
      <LifeBuoy aria-hidden className="block-6 inline-6 shrink-0 text-gold" />{t("citizenEntry")}
    </h2>
    {busy && !opening && <p role="status">{t("loading")}</p>}
    {logoutFailed && <p role="alert">{t("citizenLogoutFailure")}</p>}
    {error && <p role="alert">{t(error.key)}</p>}
    {expiry ? <>
      <Action icon={RefreshCw} disabled={busy} label={t("retry")} onPress={() => { submit().catch(fail); }} />
      <Action icon={LogOut} disabled={busy} variant="secondary" label={t("logout")} onPress={logout} />
    </> : demo ? <>
      {opening && !error && !logoutFailed
        ? <Skeleton shape="hint" hint={t("demoCitizenHint")} label={t("loading")} />
        : <p>{t("demoCitizenHint")}</p>}
      <Action icon={LifeBuoy} disabled={busy} label={t("demoCitizenStart")} onPress={() => { borrow().catch(fail); }} />
      <Action icon={ShieldCheck} disabled={busy} variant="secondary" label={t("demoSwitch")} onPress={leave} />
    </> : <>
      <PhoneProof key={String(!!verify)} locale={locale} busy={busy} sent={!!verify} submit={submit}
        invalid={!!error?.validationFor(["phone", "code"]).fields.size} fail={() => { fail(undefined); }} />
      <Action icon={verify ? X : ShieldCheck} disabled={busy} variant="secondary" label={t(verify ? "cancel" : "staffEntry")}
        onPress={verify ? () => { challenge(undefined); report(undefined); } : leave} />
    </>}
  </section>;
}
