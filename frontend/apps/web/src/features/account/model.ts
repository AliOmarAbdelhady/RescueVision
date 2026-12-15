import { z } from "zod";
import type { account, Profile } from "@rescuevision/api";

export const fields = {
  login: ["email", "password"],
  request: ["email"],
  confirm: ["token", "new_password"],
  accept: ["token", "new_password"],
  edit: ["full_name", "phone"],
  change: ["current_password", "new_password"],
} as const;

export type Mode = keyof typeof fields;
export const limits = {
  email: 254, password: 128, token: 80, new_password: 128, current_password: 128,
  full_name: 120, phone: 32,
};
export const checks = {
  email: z.email().max(limits.email),
  password: z.string().min(1).max(limits.password),
  token: z.string().trim().min(1).max(limits.token),
  new_password: z.string().min(12).max(limits.new_password),
  current_password: z.string().min(1).max(limits.current_password),
  full_name: z.string().trim().min(1).max(limits.full_name),
  phone: z.string().max(limits.phone).regex(/^[0-9+() -]*$/),
};

export function initial(user: Profile | null) {
  return {
    email: "", password: "", token: "", current_password: "", new_password: "",
    full_name: user?.full_name ?? "", phone: user?.phone ?? "",
  };
}

export async function submit(api: ReturnType<typeof account>, mode: Mode, value: ReturnType<typeof initial>) {
  const { email, password, current_password, new_password, full_name, phone } = value;
  const token = value.token.trim();
  switch (mode) {
    case "login":
      {
        const result = await api.begin({ email, password });
        return result.kind === "session" ? { user: result.user } : { challenge: result, user: null };
      }
    case "edit":
      return { user: await api.update({ full_name: full_name.trim(), phone: phone || null }), notice: "done" } as const;
    case "change":
      return { user: await api.update({ current_password, new_password }), notice: "reset" } as const;
    case "request":
      await api.request({ email });
      return { user: null, notice: "requested" } as const;
    case "confirm":
      await api.confirm({ token, new_password });
      return { user: null, notice: "reset" } as const;
    case "accept":
      await api.accept({ token, password: new_password });
      return { user: null, notice: "accepted" } as const;
  }
}
