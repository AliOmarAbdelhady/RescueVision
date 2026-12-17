import { expect, test } from "vitest";
import { gateway } from "./client";
import { ApiError } from "./problem";
import { teams } from "./teams";

const id = "01939a00-0000-7000-8000-000000000002";
const profile = {
  id, email: "a@example.org", full_name: "Admin", phone: null, role_code: "AGENCY_ADMIN",
  agency: { id, name: "Own" }, mfa_enabled: false, permissions: ["team.manage"],
};
const vehicle = { id, agency_id: id, team_id: null, vehicle_type: "BOAT", call_sign: "B-1", plate_number: null,
  max_water_depth_cm: 40, status: "AVAILABLE" };
function api(body: unknown) {
  const seen: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    seen.push(request);
    return Promise.resolve(Response.json(body));
  } });
  return { seen, api: teams(client, profile) };
}

test("team writes return only contract-shaped rows", async () => {
  expect((await api(vehicle).api.editVehicle(id, { team_id: null })).call_sign).toBe("B-1");
  await expect(api({ ...vehicle, status: "LOST" }).api.editVehicle(id, { status: "AVAILABLE" }))
    .rejects.toBeInstanceOf(ApiError);
  await expect(api({ ...vehicle, max_water_depth_cm: "40" }).api.createVehicle({ call_sign: "B-1", vehicle_type: "BOAT" }))
    .rejects.toBeInstanceOf(ApiError);
});

test("member commands refuse malformed IDs before sending", async () => {
  const none = api({});
  await expect(none.api.remove(id, "../../users")).rejects.toThrow();
  await expect(none.api.lead("x", id, true)).rejects.toThrow();
  expect(none.seen).toHaveLength(0);
});
