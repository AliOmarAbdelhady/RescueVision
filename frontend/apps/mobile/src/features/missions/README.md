# feature: missions (mobile)

Assigned cases/areas for this responder. Scope: mission list, mission/area detail,
status transitions (assigned → in-progress → done), links into `case/[id]` route.
Data via `useMissions` / `useMission(id)` hooks from `@rescuevision/api`.

RT-05 opens on request and uses the authenticated Expo streaming transport for incident updates.
Show ordered segments in groups of 25 only with a live stream, open participating incident,
open mission and matching active route. A withdrawn, superseded or invalidated route has no
directions. Leaving the foreground closes the detail and its subscription. No offline navigation.
