import { Plus } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { intent } from "@rescuevision/api";
import { digest, rasterUpload, type Registration } from "@rescuevision/api/src/imagery";
import { Command, Invalid } from "@rescuevision/ui";
import { ascii, describe } from "../common";
import { Upload } from "./capture-upload";
import { ImportJob } from "./import-job";
import { edges, pick, ring, type Locale, type Props } from "./manage";

const types = ["ORTHOMOSAIC", "DSM", "DTM", "MESH_3D_TILES"] as const;
const resolution = z.string().transform(v => ascii(v).replace("٫", ".")).pipe(z.string().regex(/^(?:\d+(?:\.\d+)?)?$/))
  .transform(v => v === "" ? undefined : Number(v)).pipe(z.number().min(0.001).max(99999).optional());
type Source = Pick<Registration, "product_type" | "expected_sha256">;
interface PropsForRegister {
  api: ReturnType<typeof rasterUpload>; locale: Locale; id: string; source: Source; lock: (busy: boolean) => void;
}
function Register({ api, locale, id, source, lock }: PropsForRegister) {
  const { t } = locale;
  const [job, follow] = useState<string>();
  const [attempt] = useState(() => intent());
  if (job) return <ImportJob api={api.jobs} locale={locale} lock={lock} initial={job} kind="REGISTER_RASTER" />;
  return <>
    <p>{t(source.product_type)}</p>
    <bdi className="wrap-anywhere">{source.expected_sha256}</bdi>
    <Command icon={Plus} locale={locale} label={t("rasterRegister")} inputs={[...edges(t),
      { key: "resolution_m", schema: resolution, limit: 18, label: t("rasterResolution") }]}
      after={() => Promise.resolve()} describe={cause => describe(locale, cause)} run={async input => {
        const body: Registration = { ...source, intent_id: id, resolution_m: resolution.parse(input.resolution_m),
          bounds: { type: "Polygon", coordinates: [ring(t, input)] } };
        lock(true);
        try { follow(await attempt.send(body, key => api.register(body, key))); }
        finally { lock(false); }
        return t("jobQueued");
      }} />
  </>;
}

export function RasterRegistration({ client, scope, incident, session, locale }: Pick<Props, "client" | "scope" | "locale"> & {
  incident: string; session: string;
}) {
  const { t } = locale;
  const api = rasterUpload(client, scope, incident, session);
  const [source, store] = useState<Source>();
  return <Upload api={api} locale={locale} accept="image/tiff,application/zip" max={2048}
    label={t("rasterSend")} fileLabel={t("rasterFile")} inputs={[pick(t, "product_type", t("rasterType"), types),
      { key: "digest", label: t("rasterDigest"), schema: digest, limit: 64 }]}
    prepare={(origin, file, input) => {
      const product_type = z.enum(types).parse(input.product_type);
      if ((product_type === "MESH_3D_TILES") !== (file.type === "application/zip")) throw new Invalid({ product_type: t("invalidField") });
      const expected_sha256 = digest.parse(input.digest);
      const draft = api.prepare(origin, file, expected_sha256, input.multipart === "yes");
      store({ product_type, expected_sha256 });
      return draft;
    }} accepted={(id, lock) => source && <Register key={id} api={api} locale={locale} id={id} source={source} lock={lock} />} />;
}
