# Individual fermentation guidance and journal

## Scope and binding source

This document records the Brauhaus2 implementation for BeerDataStore issue #94. The binding backend reference is commit `174c856673cfd9114a76b291be55f207c730c0ba` and its `docs/codex/fermentation-guidance.md` plus OpenAPI. BeerDataStore is authoritative. Brauhaus2 only edits recommendations, sends explicit manual commands, and displays actual history and observations.

No automatic transition, countdown, maturity evaluation, sensor target transfer, heating/cooling control, gateway extension, or firmware behavior is introduced.

## UI ownership

The existing `/finished-brews/{id}/measurements` dashboard remains the only finished-brew detail view. Its order is current values, phase rail, existing charts, fermentation journal, and existing action/sensor areas. The compact phase rail opens phase details, where an existing plan entry can be edited or removed alongside its actual runs. The existing lifecycle dropdown continues to offer valid lifecycle transitions and labels unplanned phases; choosing an unplanned phase allows either a plan-only write or an immediate start.

The recipe editor's existing “Gärung & Reifung” area contains Hauptgärung, optional Diacetylrast, optional Cold Crash, Reifung, and Karbonisierung. Optional phases have no generated defaults. Editing hydrates existing values; disabling an existing optional phase sends the backend removal marker.

## State and request ownership

`fermentationReducer.guidanceByBrewId[id]` owns four independently status-bearing resources: `recipe`, `plan`, `phases`, and `journal`. Pending write IDs are scoped as `<brew>/<operation>[/<entity>]`. Reads for the same brew use latest-wins behavior. Writes for the same plan/entity use exhaust behavior to prevent duplicates.

Successful writes adopt canonical backend responses. A lifecycle change refreshes phase history only when guidance was already loaded. Measurement arrays, bubble activity, journal, and chart component identity are preserved. No new polling exists.

## Display derivation

One rail card is derived for each visible canonical phase in the order Hauptgärung, Diacetylrast, Cold Crash, Reifung. Visibility comes from recipe, plan, history, or active state. Repeated runs remain separate in details but appear once in the rail with count and aggregate known duration. The latest recorded target is displayed.

Completed, active, planned, and demonstrably skipped states use both color and text/icon. A skip is never inferred from incomplete history or an unknown recipe basis. The phase rail and open dialog update locally at elapsed minute boundaries using the active run's `startedAt`. Completed duration comes from `actualDurationSeconds`. The two displays use the same formatter, and the clock does not affect the charts or send network requests. The current-run planned duration prefers a known run value, then the batch plan, then the captured recipe. Completed runs retain their recorded values.

## Manual creation from the brew history

The form starts with the local calendar date. For `FERMENTATION`, the chosen date at local midnight becomes the explicitly supplied `fermentationStartedAt`. An optional positive whole number of days sets the primary batch-plan duration. Leaving the field blank keeps the recipe defaults. For `FINISHED`, the selected actual end date is required and must be at or after the start date. Changing status retains the draft fields and the submit handler includes only the applicable values.

## Mutation boundaries

- Plan editing/removal from phase details changes only the complete batch plan array; removal does not delete actual runs or change finished-brew state.
- “Nur einplanen” writes only the plan.
- “Hinzufügen und starten” sends only a lifecycle command with run parameters.
- A target-temperature change applies only to the currently open run.
- A phase note can be set or deleted on open and completed runs.
- Journal CRUD remains available after `FINISHED` and can optionally reference a concrete run.
- Recipe editing never mutates a finished-brew plan; finished-brew planning never mutates the recipe.

## Compatibility and errors

Each new read can fail independently. An unavailable older-backend endpoint is displayed as unavailable and never as an empty successful history. Existing measurements, actions, devices, and charts remain usable. HTTP 409 leaves canonical local state unchanged and surfaces the backend message. Null temperatures/durations remain unknown and are never displayed as zero.

Deployment of the pinned BeerDataStore commit behind `/api/database` is **Needs verification**. UI review against real historic data, especially partial histories and repeated phases, is also **Needs verification**.

## Tests

Automated coverage includes optional recipe phase add/load/remove, plan replacement, planned and spontaneous transitions, reverse/repeated phases, terminal confirmation, phase-card projection, conservative skipped inference, unknown recipe basis, run duration and target history, closed-run notes, journal CRUD at `FINISHED`, explicit-offset serialization, per-brew reducer isolation, stale/duplicate request behavior, older-backend failures, structured conflicts, and chart identity across guidance changes.
