// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach, expect, test } from "vitest";
import { Administration } from "./administration";

const adminId = "01939a00-0000-7000-8000-000000000001";
const requestId = "01939a00-0000-7000-8000-0000000000b1";
const citizenId = "01939a00-0000-7000-8000-0000000000c1";
const incidentId = "01939a00-0000-7000-8000-0000000000f1";

const platformAdmin: Profile = {
  id: adminId, email: "platform@example.org", full_name: "Platform", phone: null,
  role_code: "PLATFORM_ADMIN", agency: null, mfa_enabled: false,
  permissions: ["user.manage", "agency.manage", "citizen.block"],
};

const unmatchedRow = {
  id: requestId, citizen_id: citizenId, request_type: "HAZARD", status: "RECEIVED",
  created_at: "2026-12-15T09:00:00Z", location: { lat: 30, lon: 31 },
  location_accuracy_m: 12, people_count: null, description: "Outside polygon",
  rejection_reason: null,
};

const helpRow = {
  id: requestId, incident_id: incidentId, request_type: "HAZARD", status: "RECEIVED",
  created_at: "2026-12-15T09:00:00Z", location: { lat: 30, lon: 31 },
  location_accuracy_m: 12, people_count: null, description: "Outside polygon",
  rejection_reason: null, media_ids: [],
};

const page = (items: unknown[]) => Response.json({ items, next_cursor: null });
afterEach(cleanup);

test.each(["ar", "en"] as const)("platform admin triages unmatched requests, views citizen history, blocks and unblocks in %s", async tag => {
  const locale = language(tag);
  const { t } = locale;
  const writes: Request[] = [];
  const client = gateway({
    baseUrl: "https://console.example",
    send: request => {
      const url = new URL(request.url);
      if (request.method !== "GET") {
        writes.push(request);
        if (url.pathname.endsWith("/triage")) {
          return Promise.resolve(Response.json({ request_id: requestId, incident_id: incidentId, status: "RECEIVED" }));
        }
        if (url.pathname.endsWith("/block")) {
          return Promise.resolve(Response.json({ citizen_id: citizenId, is_blocked: true, blocked_at: "2026-12-15T10:00:00Z" }));
        }
        if (url.pathname.endsWith("/unblock")) {
          return Promise.resolve(Response.json({ citizen_id: citizenId, is_blocked: false, blocked_at: null }));
        }
      }
      if (url.pathname.endsWith("/unmatched")) return Promise.resolve(page([unmatchedRow]));
      if (url.pathname.endsWith(`/citizens/${citizenId}/requests`)) return Promise.resolve(page([helpRow]));
      return Promise.resolve(page([]));
    },
  });

  const view = render(<QueryClientProvider client={new QueryClient()}>
    <Administration client={client} user={platformAdmin} locale={locale} />
  </QueryClientProvider>);
  const user = userEvent.setup();

  await user.click(view.getByRole("button", { name: t("citizenModeration") }));
  await view.findByText("Outside polygon");

  await user.click(view.getByRole("button", { name: t("unmatchedAssign") }));
  await user.type(view.getByLabelText(t("reportIncident")), incidentId);
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  await view.findByText(t("done"));
  expect(await writes[0]?.json()).toEqual({ action: "ASSIGN_INCIDENT", incident_id: incidentId });

  await user.click(view.getByRole("button", { name: t("unmatchedReject") }));
  await user.type(view.getByLabelText(t("intakeReason")), "Spam report");
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  expect(await writes[1]?.json()).toEqual({ action: "REJECT", reason: "Spam report" });

  const [lookup] = view.getAllByRole("button", { name: t("citizenLookup") });
  if (!lookup) throw new Error("Missing citizen lookup button");
  await user.click(lookup);
  await view.findByText(t("citizenHistory"));

  await user.click(view.getByRole("button", { name: t("citizenBlock") }));
  await user.type(view.getByLabelText(t("citizenBlockReason")), "Repeated abuse");
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  await view.findByText(t("citizenBlockedStatus"));
  expect(await writes[2]?.json()).toEqual({ reason: "Repeated abuse" });

  await user.click(view.getByRole("button", { name: t("citizenUnblock") }));
  await user.click(view.getByRole("button", { name: t("continueAction") }));
  await view.findByText(t("citizenUnblockedStatus"));
  expect(await writes[3]?.json()).toEqual({ reason: null });
});

test("non-platform admin or user without citizen.block sees no citizen moderation panel", () => {
  const locale = language("en");
  const client = gateway({ baseUrl: "https://console.example", send: () => Promise.resolve(page([])) });
  const agencyAdmin: Profile = {
    ...platformAdmin, role_code: "AGENCY_ADMIN", agency: { id: incidentId, name: "Agency" },
    permissions: ["user.manage", "team.manage"],
  };
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <Administration client={client} user={agencyAdmin} locale={locale} />
  </QueryClientProvider>);
  expect(view.queryByRole("button", { name: locale.t("citizenModeration") })).toBeNull();
});
