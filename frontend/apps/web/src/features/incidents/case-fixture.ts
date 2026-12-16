import type { AssistanceCase } from "@rescuevision/api";

const incident = "01939a00-0000-7000-8000-0000000000f1";
const id = "01939a00-0000-7000-8000-0000000000a1";
export const row: AssistanceCase = {
  id, incident_id: incident, code: "CASE-1", source: "AI_DETECTION", track_id: id, citizen_request_id: null, reported_by: null,
  location: { lat: 30, lon: 31 }, location_error_m: 5, people_count: 2, building_id: null, assigned_mission_id: null,
  transported_to_facility_id: null, triage: "UNTRIAGED", triage_colour: "UNKNOWN", status: "DETECTED",
  verified_by: null, verified_at: null, closed_at: null, created_at: "2026-12-15T09:00:00Z",
  inside_danger_zone: true, last_seen_at: null, is_outdated: true,
};
