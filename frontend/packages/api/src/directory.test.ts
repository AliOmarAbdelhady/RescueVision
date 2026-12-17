import { expect, test } from "vitest";
import { gateway } from "./client";
import { directory } from "./directory";
import { ApiError } from "./problem";

const id = "01939a00-0000-7000-8000-000000000002";
const person = {
  id, agency_id: id, role_code: "ANALYST", full_name: "Test", job_title: null, badge_number: null,
  status: "INVITED", created_at: "2026-12-15T09:00:00Z", contact_hidden: false, email: "a@example.org",
  phone: null, last_login_at: null,
};
const profile = {
  id, email: "a@example.org", full_name: "Admin", phone: null, role_code: "AGENCY_ADMIN", agency: null,
  mfa_enabled: false, permissions: ["user.manage"],
};
function api(reply: (request: Request) => Response) {
  const seen: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    seen.push(request);
    return Promise.resolve(reply(request));
  } });
  return { seen, api: directory(client, profile) };
}

test("commands return only bodies that match the merged contract", async () => {
  const good = api(() => Response.json({ user: person, invitation_queued: false }, { status: 201 }));
  const sent = await good.api.invite({ full_name: "Test", email: "a@example.org", role_code: "ANALYST" });
  expect(sent.invitation_queued).toBe(false);
  expect(await good.seen[0]?.json()).toEqual({ full_name: "Test", email: "a@example.org", role_code: "ANALYST" });

  const missing = api(() => Response.json({ user: person }, { status: 201 }));
  await expect(missing.api.invite({ full_name: "Test", email: "a@example.org", role_code: "ANALYST" }))
    .rejects.toBeInstanceOf(ApiError);
  const wrong = api(() => Response.json({ user: { ...person, status: "DELETED" }, sessions_ended: 1 }));
  await expect(wrong.api.suspend(id)).rejects.toBeInstanceOf(ApiError);
  const reactivated = api(() => Response.json({ user: { ...person, status: "ACTIVE" }, invitation_queued: null }));
  expect((await reactivated.api.reactivate(id)).invitation_queued).toBeNull();
});

test("a malformed path value is refused before any request", async () => {
  const none = api(() => Response.json({}));
  await expect(none.api.suspend("../users")).rejects.toThrow();
  expect(none.seen).toHaveLength(0);
});

test("refusals keep their catalogued code", async () => {
  const refused = api(() => Response.json({
    status: 409, code: "cannot_suspend_self", message_key: "errors.cannot_suspend_self",
  }, { status: 409, headers: { "content-type": "application/problem+json" } }));
  const error = await refused.api.suspend(id).catch((failure: unknown) => failure);
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).key).toBe("errors.cannot_suspend_self");
  expect(refused.seen[0]?.method).toBe("POST");
  expect(new URL(refused.seen[0]?.url ?? "").pathname).toBe("/api/v1/users/" + id + "/suspend");
});
