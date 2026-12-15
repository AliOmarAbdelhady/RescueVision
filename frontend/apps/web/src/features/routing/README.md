# Web mission routes

Open an active mission in the current agency during a live incident. Users
with route.plan choose a vehicle from the paginated fleet or explicitly use
the single assigned vehicle. Enter the origin and exactly one destination,
either coordinates, a case ID or a facility ID. The server checks visibility,
incident coverage, vehicle eligibility and the 500 m snapping limit.

RT-01 offers up to three ranked alternatives or blocking segments. Compare
estimated time, length, segment order, reverse travel and unverified roads
before selecting a rank. The separate dispatch action sends the original
request plus the chosen rank and exact segment sequence. The server replans.
On a conflict, discard the choices and start a new plan. Never retry a save
automatically or assume a response for another rank confirmed the dispatch.

Inspect saved routes with RT-03 and RT-04. Require the mission's current
active route ID, fresh matching detail and a live connection before showing
segments. Status changes never imply that other road closures were lifted.
