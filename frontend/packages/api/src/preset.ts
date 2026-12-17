import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { Gateway } from "./client";
import { preset } from "./generated/directory.gen";
import type { components } from "./generated/openapi";
import type { Scope } from "./pages";
import { checked } from "./rows";

export type Layout = components["schemas"]["Layout"];
export type Widget = components["schemas"]["Widget"];

// A layout the contract accepts but the screen cannot place safely (W12). Presentation only:
// the server still authorizes every call a widget makes.
export class InvalidPreset extends Error {
  constructor() {
    super("invalid_preset");
  }
}

const safe = z.record(z.string().regex(/^[a-z][a-z0-9_]{0,31}$/), z.string().max(64).regex(/^[\w .:-]*$/));

export function placed(layout: Layout): Layout {
  const positions = new Set(layout.widgets.map(widget => String(widget.row) + ":" + String(widget.column)));
  const keys = new Set(layout.widgets.map(widget => widget.key));
  if (positions.size !== layout.widgets.length || keys.size !== layout.widgets.length) throw new InvalidPreset();
  if (!safe.safeParse(layout.filters).success) throw new InvalidPreset();
  const widgets = [...layout.widgets].sort((a, b) => a.row - b.row || a.column - b.column);
  return { ...layout, widgets };
}

// ID-14: the dashboard layout for the signed-in user's agency type and role.
export function usePreset(client: Gateway, scope: Scope) {
  return useQuery({
    queryKey: [scope, "preset"], retry: false,
    queryFn: async ({ signal }) => {
      const body = checked(preset, (await client.GET("/api/v1/view-presets/current", { signal })).data);
      return { version: body.version, layout: placed(body.layout) };
    },
  });
}
