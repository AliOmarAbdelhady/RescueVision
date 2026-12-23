import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { LogOut, RefreshCw, X, LifeBuoy, ShieldCheck } from "lucide-react";
import { ApiError, citizenSession, codeAnswer, codeTries, demoSession, servedRoot, intent, type CitizenProfile, type CitizenSession } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, CodeEntry, PhoneProof, RecoveryBoundary } from "@rescuevision/ui";
import { through } from "../aperture";
import { Help } from "./help";
import { RequestHistory } from "./history";
import { CitizenGhost, CitizenTitle, ServiceChoices, ServicesFrame } from "./ghost";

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
    <ServicesFrame locale={locale} busy={busy} logout={logout} state={<>
      {profile.phone_verified_at && <ShieldCheck aria-hidden className="block-5 inline-5 text-accent" />}
      {t(profile.phone_verified_at ? "citizenVerified" : "citizenUnverified")}
    </>}>
      <RecoveryBoundary locale={locale}>
        {screen === "help" ? <Help {...child} submission={submission} /> :
          screen === "history" ? <RequestHistory {...child} /> :
          <ServiceChoices locale={locale} busy={busy} choose={select} />}
      </RecoveryBoundary>
    </ServicesFrame>
  </QueryClientProvider>;
}

export default function Citizen({ demo, locale, leave }: { demo?: boolean; locale: Locale; leave: () => void }) {
  const { t } = locale;
  const [session] = useState(browserCitizen);
  const [profile, show] = useState<CitizenProfile>();
  const [verify, challenge] = useState<Verify>();
  const [phone, keep] = useState("");
  const wrong = useRef(0);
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
      else {
        keep(text);
        const next = await session.request(text, locale.locale);
        wrong.current = 0;
        challenge(() => next);
      }
    } catch (reason) {
      fail(reason);
    } finally { lock(false); }
  }
  function back(reason?: unknown) {
    challenge(undefined);
    report(undefined);
    if (reason) fail(reason);
  }
  // One message takes five wrong codes. After the last one, and after a block, only a new message helps.
  function prove(check: Verify, code: string) {
    return codeAnswer(async () => {
      const person = await check(code);
      return () => { through(() => { back(); show(person); }); };
    }, {
      t, wrong: () => ++wrong.current < codeTries ? t("codeWrong") + " " + t("codeAgainSms") : t("codeSpent"),
      after: (reason, refused) => {
        if (refused) return wrong.current < codeTries ? undefined : () => { back(); };
        // The code was right and the session is open; only the profile is missing.
        if (session.expiresAt() || reason instanceof ApiError && reason.status === 403) return () => { back(reason); };
      },
    });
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
  // Ends the session on this side too, so an answer that is still on the way cannot sign anybody in.
  function cancel() {
    back();
    session.logout().catch(fail);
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
  if (demo && opening && !error && !logoutFailed) return <CitizenGhost demo locale={locale} />;
  return <section data-access="" className="grid min-inline-0 gap-5">
    <CitizenTitle locale={locale} />
    {busy && !opening && <p role="status">{t("loading")}</p>}
    {logoutFailed && <p role="alert">{t("citizenLogoutFailure")}</p>}
    {error && <p role="alert">{t(error.key)}</p>}
    {expiry ? <>
      <Action icon={RefreshCw} disabled={busy} label={t("retry")} onPress={() => { submit().catch(fail); }} />
      <Action icon={LogOut} disabled={busy} variant="secondary" label={t("logout")} onPress={logout} />
    </> : demo ? <>
      <p>{t("demoCitizenHint")}</p>
      <Action icon={LifeBuoy} disabled={busy} label={t("demoCitizenStart")} onPress={() => { borrow().catch(fail); }} />
      <Action icon={ShieldCheck} disabled={busy} variant="secondary" label={t("demoSwitch")} onPress={leave} />
    </> : <>
      {verify ? <CodeEntry label={t("citizenCode")} locale={locale} check={code => prove(verify, code)}>
        {code => <Action icon={X} disabled={code.phase === "correct"} variant="secondary" label={t("cancel")}
          onPress={code.leaving ? code.skip : cancel} />}
      </CodeEntry> : <>
        <PhoneProof locale={locale} busy={busy} value={phone} submit={submit}
          invalid={!!error?.validationFor(["phone"]).fields.size} fail={() => { fail(undefined); }} />
        <Action icon={ShieldCheck} disabled={busy} variant="secondary" label={t("staffEntry")} onPress={leave} />
      </>}
    </>}
  </section>;
}
