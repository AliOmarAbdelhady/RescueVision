# 06 · Interface and accessibility

Follow [FRONTEND](../FRONTEND.md), DEC-03–06 and DEC-12. The owner's apple-design-system checkout is a **design dependency**, observed outside dev. Its `docs/FRONTEND.md:24–55`, `frontend/packages/config/tailwind/theme.css` and `tokens/index.ts`, `tokens/motion.ts`, `tokens/palette.json` describe the intended API. Wait for owner merge before using new classes. Never copy values, modify locked config or introduce another theme.

## Composition and state

- Keep Vite and TanStack Router pages and Expo Router routes thin. Feature widgets own orchestration. Add web shadcn/ui and mobile React Native Reusables wrappers in `packages/ui`. Build shared variants for action, labelled field, alert, sheet, confirmation, list row, data state, severity marker and sync receipt. Use NativeWind on Expo. No direct app primitive imports or dynamic class concatenation.
- Validate ID-14 version and layout before rendering. Map known keys to lazy components and required permissions, intersect with ID-08, apply accent to chrome only and accept only permitted layers and safe filter names. Reject unknown layouts with a recoverable error, keeping permitted emergency controls reachable. No user rearrangement. S `identity/router/admin.py:386–418` specifies row 1–24, column 1–12, up to 24 widgets and layers. Handle `preset_not_found` (S `identity/service/admin.py:538–543`).
- Validate non-sensitive filters, selection and shareable map view in router search params. Keep exact victim coordinates, credentials and free text out of URLs. Query owns server state. Use Zustand only for transient panels and interactions. Each widget handles loading skeleton, empty, denied, stale with age, error with retry and success. Isolate crashes per widget and route. Never substitute demo values for a missing response.

## Tokens and interaction (W1–W3, W8, M1)

Use opaque `bg-surface` and `bg-surface-raised` content, grouped `rounded-card` lists, semantic type and tabular changing numbers. Reserve glass for chrome, with glass-text on labels and glass-clear plus glass-dim over maps. Use one primary tint per bar. Pair severity fill and foreground tokens with icon and word. Never encode severity by agency accent. Respect system theme and explicit light/dark overrides. Mobile consumes colors(scheme), type and radius. Check owner palette parity with `node tooling/scripts/check-tokens.mjs` from frontend when available.

Use the owner's motion adapters for interruptible gestures, no animation on telemetry, keyboard actions or urgent reading. Respect reduced motion, contrast and reduced transparency, including an opaque fallback. Use native glass only where supported and the owner's blur fallback elsewhere.

Ship every `t()` key in `packages/i18n/en.json` and `ar.json` together, including errors, units, placeholders, native hints and live announcements. Enforce matching interpolation sets and locale plural rules, dates and numbers. Use logical spacing, mirror directional navigation, isolate mixed-direction identifiers and keep geographic orientation unchanged. Validate Arabic input digits before converting to wire values. Test RTL with large text and truncation. Use labelled controls, 44 × 44 minimum hit areas via a shared variant, visible focus, keyboard alternatives, focus return from dialogs and concise screen reader announcements. Never announce every position update. Provide a synchronized list action for every map action.

## Map and input bounds (W5–W7, B2, B3, B9)

Use one MapLibre instance per visible map on web and native. Reuse style and selection semantics. Generate map styles from tokens. Web deck.gl layers keep stable IDs, update changed features by ID and lazy-load heavy 3D and analytics. Native uses equivalent source and layer controls. Order basemap, imagery, damage footprints and extrusions, roads, closures, routes, zones, assets, hazards, tracks, cases, responders, then priority SOS and alert overlays. Keep legend, attribution, freshness and list available in 2D. Load only authorized precomputed products, retain 2D if unavailable and never present an expired route as safe.

Debounce viewport changes, cancel stale requests, suppress late responses and cap cached regions. Only send bbox where declared. Require ordered min_lon,min_lat,max_lon,max_lat, up to 25 km², each side at most 25 km and one degree. Ask to zoom in on overflow. GeoJSON uses longitude first, point inputs use named lat/lon with finite ranges ±90/±180 respectively (S `core/inputs.py:72–75,203–214,232–258`). For RP-13 narrow a region exceeding 5,000 features, 100,000 points or 5 MiB (S catalogue:673).

Use TanStack Form and Zod for request types, strict fields, enums, nonblank strings, list limits and cross-field constraints. Disable double submit, preserve drafts on conflict and map server errors as in [03](03-client.md). Test both boundaries and just outside. Include these cases in addition to [field and media](04-field-and-media.md).

| Form | Bounds and source in S |
|---|---|
| Staff account | Email 3–254, device info ≤200, full name 1–120 nonblank, phone ≤32 (`identity/router/__init__.py:50–62,113–127`) |
| Citizen request | Accuracy 0.01–10000 m, optional people 1–500, description 1–1000, ≤5 media IDs (`citizens/schemas.py:55–61`) |
| Building and route | Polygon inside incident 1–1,000,000 m². Require vehicle or unambiguous assigned vehicle. Surface server snapping failure beyond 500 m (catalogue:574–580,658–662) |
| Report share | Published only, ≤20 distinct active agencies (catalogue:683) |
