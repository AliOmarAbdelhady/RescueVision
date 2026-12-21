import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import openapiTS, { astToString } from "openapi-typescript";
import openapi from "../../../contracts/openapi.json";
import events from "../../../contracts/events/events.schema.json";
import problems from "../../../contracts/problems.json";

const check = process.argv.includes("--check");
const target = check ? await mkdtemp(join(tmpdir(), "rv-client-")) : "packages";
const spec = new URL("../../../contracts/openapi.json", import.meta.url);

// Inline local component references so each validator stands alone.
function inline(node: unknown, schemas: Record<string, unknown>): unknown {
  if (Array.isArray(node)) return node.map(item => inline(item, schemas));
  if (typeof node !== "object" || node === null) return node;
  const ref = (node as { $ref?: unknown }).$ref;
  if (typeof ref === "string") return inline(schemas[ref.replace("#/components/schemas/", "")], schemas);
  return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, inline(value, schemas)]));
}

async function generate() {
  const source = await readFile(spec, "utf8");
  const hash = createHash("sha256").update(source).digest("hex");
  const types = astToString(await openapiTS(source));
  const catalogue = Object.fromEntries(Object.entries(problems).map(([code, entry]) =>
    [code, { key: entry.message_key, statuses: entry.statuses }]));
  const { payloads, ...frames } = events;
  const validators = Object.entries(payloads).map(([key, payload]) =>
    "  " + JSON.stringify(key) + ": z.fromJSONSchema(" + JSON.stringify(payload.schema) + "),");
  const schemas = openapi.components.schemas;
  const summaries = schemas.rescuevision_api__incidents__schemas__Summary;
  const models = {
    intakeDecision: schemas.Decision,
    intakeDuplicate: schemas.Duplicate,
    intakeReject: schemas.Reject,
    intakeNew: schemas.NewCase,
    intakeLink: schemas.LinkCase,
    intakeHazard: schemas.AsHazard,
    intakeRoadObservation: schemas.AsRoadObservation,
    intakeRow: schemas.Intake,
    intakeDetail: schemas.IntakeDetail,
    unmatchedRequest: schemas.Unmatched,
    unmatchedAssign: schemas.AssignIncident,
    unmatchedReject: schemas.RejectUnmatched,
    unmatchedTriaged: schemas.Triaged,
    citizenStanding: schemas.Standing,
    citizenUnblock: schemas.Unblock,
    assistanceCase: schemas.Case,
    caseReceipt: schemas.CaseReceipt,
    caseVerify: schemas.CaseVerify,
    caseAssign: schemas.CaseAssign,
    facilityRow: schemas.Facility,
    hazardRule: schemas.Rule,
    fieldReport: schemas.CaseReport,
    caseTriage: schemas.SetTriage,
    caseProgress: schemas.Progress,
    caseNote: schemas.NoteEvent,
    casePhoto: schemas.PhotoEvent,
    caseLocation: schemas.LocationEvent,
    casePatch: schemas.Patch,
    caseEvent: schemas.Event,
    citizenRequest: schemas.HelpRequest,
    citizenHelp: schemas.Help,
    citizenHelpReceipt: schemas.HelpReceipt,
    citizenSend: schemas.Send,
    citizenChallenge: schemas.Challenge,
    citizenVerify: schemas.CitizenVerify,
    citizenAccess: schemas.Session,
    citizenProfile: schemas.CitizenProfile,
    citizenPreference: schemas.Preference,
    citizenLogout: schemas.LoggedOut,
    agency: schemas.rescuevision_api__identity__router__admin__AgencyOut,
    agencySummary: schemas.AgencySummaryOut,
    audit: schemas.AuditEntryOut,
    preset: schemas.Preset,
    assignment: schemas.Assignment,
    rosterEntry: schemas.RosterEntry,
    assignmentCandidate: schemas.AssignmentCandidate,
    grantAccess: schemas.GrantAccess,
    accessReceipt: schemas.AccessReceipt,
    revokeAccess: schemas.RevokeAccess,
    revokeReceipt: schemas.RevokeReceipt,
    accountInvitation: schemas.AccountInvitation,
    invitationAnswer: schemas.InvitationAnswer,
    invitationReceipt: schemas.InvitationReceipt,
    history: schemas.History,
    compoundAlert: schemas.rescuevision_api__hazards__schemas__Alert,
    compoundDetail: schemas.AlertDetail,
    alertTransition: schemas["Transition-Output"],
    resolution: schemas.rescuevision_api__hazards__schemas__Resolution,
    hazard: schemas.Hazard,
    hazardReport: schemas.Report,
    hazardChange: schemas.Change,
    hazardReceipt: schemas.rescuevision_api__hazards__schemas__Reported,
    hazardDetail: schemas.rescuevision_api__hazards__schemas__Detail,
    asset: schemas.Asset,
    assetInput: schemas.AssetCreate,
    assetEdit: schemas.rescuevision_api__hazards__schemas__Edit,
    powerInput: schemas.SetPower,
    marked: schemas.Marked,
    deviceReceipt: schemas.DeviceReceipt,
    member: schemas.Member,
    mission: schemas.Mission,
    missionDetail: schemas.rescuevision_api__incidents__mission_models__Detail,
    notification: schemas.Notification,
    participant: schemas.Participant,
    person: schemas.UserOut,
    positionBatch: schemas.Batch,
    positionReceipt: schemas.rescuevision_api__incidents__field_models__Accepted,
    latestPosition: schemas.Latest,
    positionSample: schemas.Sample,
    raiseAlert: schemas.RaiseAlert,
    receipt: schemas.rescuevision_api__incidents__mission_models__Receipt,
    uploadGrant: schemas.Upload,
    mediaDownload: schemas.MediaDownload,
    uploadAccepted: schemas.rescuevision_api__core__upload_models__Accepted,
    uploadState: schemas.Status,
    importJob: schemas.rescuevision_api__roads__schemas__Accepted,
    buildingJob: schemas.BuildingAccepted,
    jobDetail: schemas.JobDetail,
    jobAccepted: schemas.AnalysisAccepted,
    routeRequest: schemas.Request,
    routeSave: schemas.Save,
    routePlan: schemas.Plan,
    routeSummary: schemas.rescuevision_api__routing__schemas__Summary,
    routeDetail: schemas.rescuevision_api__routing__schemas__Detail,
    roadSegment: schemas.Segment,
    roadDetail: schemas.rescuevision_api__roads__schemas__Detail,
    roadObservation: schemas.Observation,
    roadReported: schemas.rescuevision_api__roads__schemas__Reported,
    observationInput: schemas.ObservationInput,
    role: schemas.RoleOut,
    sosAlert: schemas.rescuevision_api__incidents__field_models__Alert,
    sosReceipt: schemas.rescuevision_api__incidents__field_models__Receipt,
    team: schemas.Team,
    teamCreate: schemas.TeamCreate,
    vehicle: schemas.Vehicle,
    vehicleCreate: schemas.VehicleCreate,
    zone: schemas.rescuevision_api__incidents__schemas__Zone,
  };
  const reports = { reportAccepted: schemas.ReportAccepted, reportDownload: schemas.ReportDownload,
    reportShare: schemas.Share, reportCreate: schemas.ReportCreate, reportEdit: schemas.ReportEdit,
    returnReport: schemas.Return, approveReport: schemas.Approval, reportSummary: schemas.ReportSummary, reportDetail: schemas.ReportDetail };
  const pricing = { priceRow: schemas.CostProfile, priceDetail: schemas.ProfileDetail,
    costRow: schemas.Cost, computeCost: schemas.Compute,
    priceCreate: schemas.NewProfile, pricePatch: schemas.UpdateProfile };
  const imagery = {
    similarMatch: schemas.Match,
    assessmentReview: schemas.AssessmentReview,
    assessmentResult: schemas.ReviewResult,
    assessmentProposal: schemas.Proposal,
    assessmentProposed: schemas.Proposed,
    buildingCreate: schemas.BuildingCreate,
    buildingEdit: schemas.BuildingEdit,
    buildingImage: schemas.BuildingImage,
    assessmentRow: schemas.Assessment,
    buildingRow: schemas.Building,
    damageRow: schemas.DamageSummary,
    detection: schemas.Detection,
    detectionDetail: schemas.DetectionDetail,
    detectionReview: schemas.DetectionReview,
    track: schemas.Track,
    trackDetail: schemas.TrackDetail,
    trackConversion: schemas.Convert,
    jobRow: schemas.Job,
    rasterRow: schemas.Raster,
    layerInfo: schemas.MapInfo,
    collection: schemas.FeatureCollection,
    mapBoard: schemas.Board,
    modelRow: schemas.Model,
    captureSession: schemas.CaptureSession,
    captureSummary: schemas.CaptureSummary,
    captureImage: schemas.CaptureImage,
    imageDetail: schemas.ImageDetail,
    imageLocation: schemas.Correction,
    batchCreate: schemas.BatchCreate,
    batchEdit: schemas.BatchEdit,
    batchSummary: schemas.BatchSummary,
    fileDownload: schemas.FileDownload,
    batchCounts: schemas.BatchCounts,
    batchFilesAdd: schemas.BatchFilesAdd,
    batchFilesReceipt: schemas.BatchFilesReceipt,
    batchFile: schemas.BatchFile,
    batchFileCorrection: schemas.BatchFileCorrection,
    batchFileCorrected: schemas.BatchFileCorrected,
    fileParts: schemas.FileParts,
    signPartsRequest: schemas.SignPartsRequest,
    signedParts: schemas.SignedParts,
    completeFileRequest: schemas.CompleteFileRequest,
    fileAccepted: schemas.FileAccepted,
    preflightRequest: schemas.PreflightRequest,
    preflightAccepted: schemas.PreflightAccepted,
    analyzeRequest: schemas.AnalyzeRequest,
    analyzeAccepted: schemas.AnalyzeAccepted,
    batchCancelRequest: schemas.BatchCancelRequest,
    batchResumeRequest: schemas.BatchResumeRequest,
    batchActionReceipt: schemas.BatchActionReceipt,
    batchStep: schemas.BatchStep,
    stepRetryRequest: schemas.StepRetryRequest,
    stepAccepted: schemas.StepAccepted,
    batchArtifact: schemas.BatchArtifact,
    batchProposal: schemas.BatchProposal,
    proposalReviewRequest: schemas.ProposalReviewRequest,
    proposalReviewed: schemas.ProposalReviewed,
  };
  const emit = (models: Record<string, unknown>) => ['import { z } from "zod";', ...Object.entries(models).map(([name, schema]) =>
    "export const " + name + " = z.fromJSONSchema(" + JSON.stringify(inline(schema, schemas)) + ");"), ""].join("\n");
  return {
    api: {
      "summary.gen.ts": 'import { z } from "zod";\nexport const summary = z.fromJSONSchema(' + JSON.stringify(inline(summaries, schemas)) + ");\n",
      "directory.gen.ts": emit(models),
      "reports.gen.ts": emit(reports),
      "pricing.gen.ts": emit(pricing),
      "imagery.gen.ts": emit(imagery),
      "openapi.ts": "// Contract SHA256 " + hash + "\n" + types,
    },
    contracts: {
      "problems.gen.ts": "export const problems = " + JSON.stringify(catalogue, null, 2)
        + " as const;\nexport type ProblemCode = keyof typeof problems;\n",
      "events.gen.ts": [
        'import { z } from "zod";',
        ...Object.entries(frames).map(([key, schema]) =>
          "export const " + key + " = z.fromJSONSchema(" + JSON.stringify(schema) + ");"),
        "export const payloadSchemas = {", ...validators, "} as const;", "",
      ].join("\n"),
    },
  };
}

async function compare(dir: string, output: string) {
  const files = (await readdir(output)).sort();
  if (JSON.stringify(files) !== JSON.stringify((await readdir(dir)).sort())) {
    throw new Error("Unexpected or missing generated files in " + dir);
  }
  for (const file of files) {
    const expected = await readFile(join(output, file));
    if (!expected.equals(await readFile(join(dir, file)))) {
      throw new Error("Run pnpm generate:api to update " + join(dir, file));
    }
  }
}

try {
  for (const [name, files] of Object.entries(await generate())) {
    const dir = join(name, "src", "generated");
    const output = join(target, dir);
    await mkdir(output, { recursive: true });
    for (const [file, content] of Object.entries(files)) {
      await writeFile(join(output, file), content);
    }
    if (check) await compare(join("packages", dir), output);
  }
} finally {
  if (check) await rm(target, { recursive: true, force: true });
}
