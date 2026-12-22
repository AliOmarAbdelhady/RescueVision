import { z } from "zod";
import { ApiError, readProblem } from "./problem";

// The public demo: a separate stack with fictional people, served under one path
// of the site (docs/DEMO.md). It has no part in the product's own contract.
export const demoRoot = "/demo";
export const demoDesk = ["government", "ems", "police", "fire", "analyst", "admin"] as const;
export const demoCrew = ["ambulance", "rescue", "patrol", "citizen"] as const;
export type DemoPerson = (typeof demoDesk)[number] | (typeof demoCrew)[number];

export function servedRoot(path = window.location.pathname) {
  return path === demoRoot || path.startsWith(demoRoot + "/") ? demoRoot : "";
}

// Opens a session as one of the demo's people. The web console receives it as a
// cookie; the field app and citizen services adopt the returned value.
export async function demoSession(baseUrl: string, person: DemoPerson, client_type: "WEB" | "MOBILE",
  send: (request: Request) => Promise<Response> = request => fetch(request)): Promise<unknown> {
  let response: Response;
  try {
    response = await send(new Request(baseUrl + "/api/v1/demo/enter", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ person, client_type }),
    }));
  } catch { throw new ApiError(0); }
  if (!response.ok) throw await readProblem(response);
  const parsed = z.object({ session: z.unknown() }).safeParse(await response.json());
  if (!parsed.success) throw new ApiError(0);
  return parsed.data.session;
}
