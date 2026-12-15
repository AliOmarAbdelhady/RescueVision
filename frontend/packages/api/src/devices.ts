import { z } from "zod";
import type { Gateway } from "./client";
import { deviceReceipt } from "./generated/directory.gen";
import { ApiError } from "./problem";
import { checked, uuid } from "./rows";

export interface Registration {
  platform: "IOS" | "ANDROID";
  token: string;
  key: string;
}

export async function register(client: Gateway, input: Registration) {
  const { data } = await client.POST("/api/v1/me/devices", {
    params: { header: { "Idempotency-Key": uuid(input.key) } },
    body: { platform: input.platform, push_token: z.string().min(1).max(512).regex(/^\S+$/).parse(input.token) },
  });
  return checked(deviceReceipt, data).device_id;
}

export async function unregister(client: Gateway, id: string) {
  try {
    const { data } = await client.DELETE("/api/v1/me/devices/{device_id}", {
      params: { path: { device_id: uuid(id) } },
    });
    if (checked(deviceReceipt, data).device_id !== id) throw new ApiError(0);
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "device_not_found")) throw error;
  }
}
