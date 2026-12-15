import example from "../../../../contracts/events/fixtures/envelope.json";

const id = example.correlation_id;
export const eventExamples = [
  ...["case.created", "case.updated", "case.closed"].map(type => ({ type, payload: { case_id: id } })),
  { type: "citizen_request.received", payload: { citizen_request_id: id, request_type: "TRAPPED" } },
  { type: "citizen_request.updated", payload: { citizen_request_id: id, status: "REJECTED" } },
  ...["hazard.reported", "hazard.updated"].map(type => ({ type, payload: { hazard_id: id } })),
  { type: "route.planned", payload: { mission_id: id, route_id: example.incident_id } },
  { type: "route.invalidated", payload: { route_id: example.incident_id } },
].map(event => ({ ...example, ...event }));
