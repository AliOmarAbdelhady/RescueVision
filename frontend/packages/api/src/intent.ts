import { ApiError } from "./problem";

const replaced: readonly (string | undefined)[] = ["idempotency_key_reused", "idempotency_key_expired"];

// One Idempotency-Key per intended command body (B5). The same body reuses its key on retry,
// a different body gets a new key, and success or a reused or expired key ends the intent.
export function intent(random: () => string = () => crypto.randomUUID()) {
  let current: { body: string; key: string } | undefined;
  return {
    async send<T>(body: unknown, command: (key: string) => Promise<T>) {
      const text = JSON.stringify(body);
      if (current?.body !== text) current = { body: text, key: random() };
      try {
        const result = await command(current.key);
        current = undefined;
        return result;
      } catch (error) {
        if (error instanceof ApiError && replaced.includes(error.code)) current = undefined;
        throw error;
      }
    },
  };
}
export type Intent = ReturnType<typeof intent>;
