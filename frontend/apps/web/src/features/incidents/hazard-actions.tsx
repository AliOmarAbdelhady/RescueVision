import { MapPin, Paperclip, Pencil, Trash2, Upload, VectorSquare } from "lucide-react";
import { hazardsForRules as kinds, intent, staffMedia, storageOrigin,
  type Gateway, type Hazards, type PhotoDraft, type Profile, type Scope, type StaffMedia, type components } from "@rescuevision/api";
import { rejection } from "@rescuevision/i18n";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { Action, Command, FileField, Invalid, type Input } from "@rescuevision/ui";
import { ascii, describe, Results, useCommand } from "../common";
import { edges, pick, point, pointFields, ring, severity, type Locale } from "./manage";
import { DetailWait } from "./shelf-ghosts";

type Model = components["schemas"];
interface Props { api: Hazards; locale: Locale; user: Profile }
interface ReportProps extends Props { client: Gateway; scope: Scope; incident: string }
const accuracy = z.preprocess(ascii, z.string().regex(/^\d{1,5}(\.\d{1,4})?$/)
  .refine(value => Number(value) >= 0.01 && Number(value) <= 10000));
const depth = z.preprocess(ascii, z.string().regex(/^\d{0,4}$/).refine(value => Number(value) <= 2000));
const uploadStates = { PENDING: "uploadPending", UPLOADED: "uploadReceived", VERIFYING: "uploadChecking",
  ACCEPTED: "uploadAccepted", REJECTED: "uploadRejected", EXPIRED: "uploadExpired" } as const;

function evaluates(user: Profile) {
  return user.permissions.includes("analysis.run") || user.permissions.includes("alert.resolve");
}

function VerifyPhoto({ media, draft, id, actor, incident, locale, attach }: {
  media: StaffMedia; draft: PhotoDraft; id: string; actor: string; incident: string;
  locale: Locale; attach: (id: string) => void;
}) {
  const query = media.useStatus(id);
  const row = query.isSuccess && !query.isFetching ? query.data : undefined;
  const accepted = row && draft.accepted(row, actor, incident, "HAZARD_PHOTO");
  return <Results locale={locale} query={query} pending={<DetailWait lines={["md"]} />}>
    {row && <p role="status">{locale.t(uploadStates[row.status])}</p>}
    {row?.status === "REJECTED" && <p role="alert">{rejection(locale.t, row.reject_code)}</p>}
    {accepted && <Action icon={Paperclip} variant="secondary" label={locale.t("helpPhotoAttach")} onPress={() => { attach(accepted); }} />}
  </Results>;
}

function HazardPhoto({ client, scope, incident, actor, locale, attached, attach }: {
  client: Gateway; scope: Scope; incident: string; actor: string; locale: Locale;
  attached?: string; attach: (id?: string) => void;
}) {
  const { t } = locale;
  const [media] = useState(() => {
    const origin = storageOrigin(import.meta.env.VITE_STORAGE_ORIGIN as unknown);
    return origin ? staffMedia(client, scope, incident, origin) : undefined;
  });
  const [draft, save] = useState<PhotoDraft>();
  const [id, update] = useState<string>();
  const [failure, fail] = useState<string>();
  const [busy, wait] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => { active.current?.abort(); }, []);
  if (!media) return <p className="text-sm text-fg-muted">{t("uploadOrigin")}</p>;
  function transfer(next: PhotoDraft) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    wait(true);
    fail(undefined);
    next.transfer(controller.signal).then(update).catch((error: unknown) => {
      fail(describe(locale, error).message);
    }).finally(() => { active.current = null; wait(false); });
  }
  return <div className="grid gap-2">
    <p className="text-sm text-fg-muted">{t("sosPhotoHelp")}</p>
    <FileField label={t("sosPhotoPick")} disabled={busy} accept="image/jpeg,image/png,image/webp" choose={file => {
      save(undefined);
      update(undefined);
      fail(undefined);
      attach(undefined);
      if (!file) return;
      try {
        const next = media.draft("HAZARD_PHOTO", file, crypto.randomUUID(), crypto.randomUUID());
        save(next);
        transfer(next);
      } catch { fail(t("invalidField")); }
    }} />
    {busy && <p role="status">{t("loading")}</p>}
    {failure && <p role="alert">{failure}</p>}
    {draft && failure && <Action icon={Upload} variant="secondary" label={t("helpPhotoResume")} onPress={() => { transfer(draft); }} />}
    {draft && id && !attached && <VerifyPhoto media={media} draft={draft} id={id} actor={actor}
      incident={incident} locale={locale} attach={next => { attach(next); }} />}
    {attached && <>
      <p role="status">{t("uploadAccepted")}</p>
      <Action icon={Trash2} destructive variant="secondary" label={t("sosPhotoRemove")} onPress={() => { attach(undefined); save(undefined); update(undefined); }} />
    </>}
  </div>;
}

export function Report({ api, locale, user, client, scope, incident }: ReportProps) {
  const command = useCommand({ api, locale });
  const [attempt] = useState(() => intent());
  const [mediaId, setMediaId] = useState<string>();
  const { t } = locale;
  if (!user.permissions.includes("hazard.report")) return null;
  const fields: Input[] = [
    pick(t, "hazard_type", t("hazardKind"), kinds), severity(locale),
    { key: "location_error_m", label: t("hazardAccuracy"), limit: 10, schema: accuracy },
    { key: "water_depth_cm", label: t("hazardWater"), limit: 4, schema: depth },
  ];
  async function submit(values: Record<string, string>, geom: Model["Report"]["geom"]) {
    const hazard_type = z.enum(kinds).parse(values.hazard_type);
    const water = depth.parse(values.water_depth_cm);
    if (water && hazard_type !== "FLOOD_WATER") throw new Invalid({ water_depth_cm: t("invalidField") });
    const body: Model["Report"] = {
      geom, hazard_type, severity: Number(values.severity),
      location_error_m: Number(accuracy.parse(values.location_error_m)),
      attributes: water ? { water_depth_cm: Number(water) } : {},
      ...(mediaId ? { media_id: mediaId } : {}),
    };
    await attempt.send(body, key => api.report(body, key));
    setMediaId(undefined);
    return t("done");
  }
  return <>
    <HazardPhoto client={client} scope={scope} incident={incident} actor={user.id} locale={locale}
      attached={mediaId} attach={setMediaId} />
    <Command icon={MapPin} {...command} label={t("hazardPoint")} inputs={[...fields, ...pointFields(t)]}
      run={values => submit(values, { type: "Point", coordinates: point(t, values) })} />
    <Command icon={VectorSquare} {...command} label={t("hazardPolygon")} inputs={[...fields, ...edges(t)]}
      run={values => submit(values, { type: "Polygon", coordinates: [ring(t, values)] })} />
  </>;
}

export function Review({ api, locale, user, row }: Props & { row: Pick<Model["Hazard"], "id" | "status" | "expires_at"> }) {
  const command = useCommand({ api, locale });
  const { t } = locale;
  const [opened] = useState(Date.now);
  if (!evaluates(user) || !(user.permissions.includes("case.verify") || user.permissions.includes("alert.resolve"))) return null;
  if (row.status !== "SUSPECTED" && row.status !== "CONFIRMED") return null;
  const choices: Model["Change"]["status"][] = ["MITIGATED", "EXPIRED"];
  if (row.status === "SUSPECTED" && (!row.expires_at || Date.parse(row.expires_at) > opened)) choices.unshift("CONFIRMED");
  return <Command icon={Pencil} {...command} label={t("hazardChange")} inputs={[
    pick(t, "status", t("status"), choices),
    { key: "note", label: t("hazardNote"), limit: 500, schema: z.string().trim().max(500) },
  ]} run={async values => {
    const status = z.enum(choices).parse(values.status);
    if (status === "CONFIRMED" && row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
      throw new Invalid({ status: t("errors.hazard_transition") });
    }
    const note = (values.note ?? "").trim();
    await api.change(row.id, { status, note: note || null });
    return t("done");
  }} />;
}
