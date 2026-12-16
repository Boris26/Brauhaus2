# Compatibility checklist

Use this checklist before changing code.

## Always check

- Does the change rename a field?
- Does the change remove a field?
- Does the change change a field type?
- Does the change change a unit, for example seconds/minutes, Celsius, liters, percentage, Plato, IBU, EBC?
- Does the change change enum/string values?
- Does the change change HTTP method, path, status code, or response body?
- Does the change change default values?
- Does the change change list ordering?
- Does the change change ID generation or ID stability?
- Does the change change polling behavior or terminal states?
- Does the change change error response shape?
- Does the change change startup/initial empty values?

## Required Codex behavior

When a compatibility-relevant change is requested, Codex must:

1. read `docs/codex/compatibility/cross-repo-contracts.md`,
2. read matching files under `docs/codex/external/`,
3. mention which contract is affected,
4. avoid breaking changes unless explicitly requested,
5. update Codex docs together with the code change,
6. write `Needs verification` for behavior that cannot be verified in the current repo.

## Never assume

- Do not assume another repository can tolerate renamed fields.
- Do not assume a UI-visible enum can be changed safely.
- Do not assume clients ignore unknown or missing fields.
- Do not assume HTTP trailing slash changes are harmless.
- Do not assume startup empty values are unused.

## Recovery additions checked for #246

- [x] Reuses the single default-namespace Socket.IO connection.
- [x] Preserves BrewSession IDs, liters, efficiency percent, and recovery timing seconds.
- [x] Treats REST resume/discard as serialized commands and socket snapshots as shared state.
- [x] Keeps `brew-session-running` as the sole trigger for BrewSession restoration and polling.
- [x] Introduces no BeerDataStore endpoint or DTO change; BeerDataStore #40 and Braumeister #146 are prerequisites.
- [ ] Verify two-client resume/discard and reconnect races on the deployed Raspberry Pi.

## Fermentation additions checked for #249

- [x] Existing `FinishedBrew.id` and `eBrewState` remain authoritative; no second beer/status model.
- [x] Celsius, degrees Plato, ISO-8601 timestamps, and sensor-window seconds are explicit.
- [x] Writes are backend-confirmed and followed by reload; no optimistic completion/assignment.
- [x] Hardware communicates with BeerDataStore, not this UI.
- [ ] Verify exact routes, aggregate DTO, action strings, and errors against BeerDataStore #42.

## Individual fermentation guidance checked for BeerDataStore #94

- [x] Verified routes, methods, DTO fields, enums, null/omission behavior, units, terminal state, and replace-all plan semantics against commit `174c856673cfd9114a76b291be55f207c730c0ba` and its OpenAPI.
- [x] Keeps recipe snapshot, batch plan, actual runs, and journal separate and keyed by `FinishedBrew.id`.
- [x] Uses canonical write responses and serializes duplicate writes; no optimistic lifecycle, plan, history, or journal success.
- [x] Preserves old dashboard, measurement, sensor, and chart behavior when new endpoints are unavailable.
- [x] Sends journal instants with explicit offsets and keeps null distinct from zero.
- [x] Adds no sensor-control, PI-control, polling, countdown, or automatic phase behavior.
- [ ] Verify deployment of the pinned BeerDataStore implementation behind `/api/database`.
- [ ] Perform developer UI review with representative legacy, repeated-run, unknown-recipe, and mobile-width datasets.

## Fermentation-action notification settings

- [x] Reuses BeerDataStore's existing `GET /config` and partial `PUT /config` endpoints.
- [x] Preserves the exact warning/reminder field names and integer-second wire units.
- [x] Uses the PUT response as canonical state and retains the draft after errors.
- [x] Allows a zero warning and rejects a zero reminder before sending.
- [ ] Verify deployment of both fields and the canonical PUT response with BeerDataStore.

## Incremental fermentation history

- [x] Preserves the unfiltered initial measurement route and DTO.
- [x] Uses the complete temperature cursor `afterTimestamp=createdAt` plus `afterId`, and additive activity `afterId`; IDs remain decimal strings.
- [x] Deduplicates at-least-once socket delivery without replacing history arrays.
- [x] Keeps pressure/bubble data separate from canonical temperature/Plato history.
- [x] Coordinated current BeerDataStore cursor/order and canonical gateway events; REST-only watermark, snapshot subscription barrier, initial/reconnect races and legacy fallback covered by regression tests.
- [x] Independent chart selections (default 6 h), shared canonical fermentation-start/completion bounds and rounded ticks for equal ranges; canonical Pa mean unchanged, optional display smoothing/deadband, segment markers preserved and paused aggregate points isolated.
- [ ] Verify deployed mixed-version recovery, clock skew and physical pause/resume behavior on hardware.


## Cumulative production temperature timeline

- [x] Existing local elapsedTime, duration, remaining time and control commands preserved.
- [x] Additive controller/frontend clock, acquisition IDs and cursor DTOs coordinated.
- [x] Read-only cursor route represented in OpenAPI; no GPIO initialization.
- [x] Replay, null gaps, duplicates, retention, recovery identity and phase overrun tested.
- [x] Existing recovery JSON supports optional clock fields without a database migration.
- [x] New archives explicitly versioned; unknown versions are not reinterpreted.
- [ ] Target-Pi disk/sensor timing and browser resize/standby validation (**Needs verification**).

## Fermentation dashboard UX correction

- [x] Uses `FinishedBrew.fermentationStartedAt`, or the original main-fermentation run from already loaded complete history if the epoch is absent/invalid, and valid terminal `endDate`; never the current/repeated phase start, `startDate`, or first observation.
- [x] Activity GET keeps paths/methods, units, IDs, cursor and no-upper-cutoff recovery contract; only its selected-range lower boundary follows the same lifecycle window as the chart.
- [x] No added polling, display-clock REST reads, backend/firmware changes, stored measurement edits or pressure smoothing changes.
- [x] Initial-window segment handling, later pauses, unknown history, independent axes and SVG clips covered by regressions.
- [x] Only successfully confirmed empty action lists hide the card; loading/errors and every existing action status remain represented.
