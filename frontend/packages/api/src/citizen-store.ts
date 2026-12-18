import { z } from "zod";
import type { Outbox } from "./outbox";
import type { CredentialStore } from "./staff";

const record = z.object({ proof: z.uuid(), session: z.string().nullable() }).strict();

// Keep a local namespace and its session in one atomic device-only write.
// An expired proof may still own unsent work. Never attach it to another login.
export function citizenStore(store: CredentialStore, open: () => Promise<Outbox>, random: () => string) {
  let proof: string | undefined;
  let loaded = false;
  const actor = (id: string) => "citizen." + id;
  async function pending(id: string) {
    const rows = await (await open()).list(actor(id));
    return rows.some(row => row.state !== "confirmed");
  }
  async function purge(id: string) {
    await (await open()).purge(actor(id));
    await store.remove();
    proof = undefined;
  }
  return {
    proof: () => proof,
    async read() {
      const raw = await store.read();
      loaded = true;
      if (raw === null) { proof = undefined; return null; }
      let value: unknown;
      try { value = JSON.parse(raw); }
      catch { return raw; }
      const parsed = record.safeParse(value);
      if (!parsed.success) {
        // Before the queue existed, a valid session had no local namespace.
        if (!z.object({ access_token: z.string(), expires_at: z.string() }).strict().safeParse(value).success) return raw;
        const id = z.uuid().parse(random());
        await store.write(JSON.stringify({ proof: id, session: raw }));
        proof = id;
        return raw;
      }
      proof = parsed.data.proof;
      // Local unlock fallback can leave a namespace without a session.
      if (parsed.data.session === null && !(await pending(proof))) await purge(proof);
      return parsed.data.session;
    },
    async write(session: string) {
      if (proof) throw new Error("Existing citizen namespace");
      const id = z.uuid().parse(random());
      await store.write(JSON.stringify({ proof: id, session }));
      proof = id;
    },
    async remove() {
      if (!proof && !loaded) throw new Error("Citizen store unavailable");
      if (!proof) return store.remove();
      const id = proof;
      await store.write(JSON.stringify({ proof: id, session: null }));
      if (!(await pending(id))) await purge(id);
    },
    async pending() { return proof ? pending(proof) : false; },
    async discard(id: string) {
      if (!proof || id !== proof) throw new Error("Citizen proof changed");
      await purge(id);
    },
  };
}
