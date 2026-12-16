import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gateway, type Profile } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { afterEach } from "vitest";
import { Administration } from "./administration";

export const own = "01939a00-0000-7000-8000-00000000000a";
export const me = "01939a00-0000-7000-8000-000000000001";
export const teamId = "01939a00-0000-7000-8000-0000000000c1";
export const locale = language("ar");

export const admin: Profile = {
  id: me, email: "admin@example.org", full_name: "Admin", phone: null, role_code: "AGENCY_ADMIN",
  agency: { id: own, name: "Own" }, mfa_enabled: false, permissions: ["user.manage", "team.manage"],
};
export const problem = (code: string, status: number) => Response.json({ status, code, message_key: "errors." + code },
  { status, headers: { "content-type": "application/problem+json" } });
export const page = (items: unknown[]) => Response.json({ items, next_cursor: null });
const cache = new QueryClient();
afterEach(() => { cleanup(); cache.clear(); });
export function setup(send: (request: Request) => Response, user = admin) {
  const writes: Request[] = [];
  const client = gateway({ baseUrl: "https://console.example", send: request => {
    if (request.method !== "GET") writes.push(request);
    return Promise.resolve(send(request));
  } });
  const view = render(<QueryClientProvider client={cache}>
    <Administration client={client} user={user} locale={locale} />
  </QueryClientProvider>);
  const person = userEvent.setup();
  return { view, writes, person, click: async (name: string) => person.click(await view.findByRole("button", { name })) };
}
