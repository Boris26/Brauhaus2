# Domain model

## BubbleActivity

The coordinated 2026-12-14 pipeline adds optional decimal-string `id`, `createdAt` and nullable `startsNewSegment` fields. The ID is the PostgreSQL persistence identity, independent of acquisition time; never round it through JavaScript Number. `windowSeconds` counts active acquisition time, excluding pauses. A later marked activity window can contain observations from both sides of a pause and is rendered as an isolated actual point. The first valid window starts the initial regular series, including a marker from initial calibration; its unmarked successor stays connected. A marked temperature record starts a new line segment. Legacy absent markers do not prove continuous measurement; gaps are only heuristic. No historical records are rewritten.

`BubbleActivity` is a technical BeerDataStore measurement window identified in transport by `deviceId` and `sequence`, with `bubbleCount`, `windowSeconds`, `averagePressureDeltaPa`, and timezone-aware `windowEndedAt`. Its UI projections are Blubbs/min (`bubbleCount * 60 / windowSeconds`) and the average differential pressure in Pa relative to the calibrated sensor baseline. Pressure may be positive, negative, or exactly zero; null or an omitted field means that a legacy row has no pressure measurement and must not become zero. Multiple devices contribute to one finished beer's chronological history, and neither device provenance nor sequence is a user-facing fermentation value. The UI makes no strong/weak/slowing/finished or Plato-stability interpretation from this data.

## Beer recipe (`Beer`)

Visible/used fields include:

- Scaling references: optional `referenceVolume` (liters of finished beer) and `referenceBrewhouseEfficiency` (percent) describe the quantities stored in the recipe. New recipes created in this UI use `10` l and `52` % as their recipe basis. Imported/existing recipes preserve values returned by the database. Legacy records without either field retain the UI compatibility fallback of `10` l / `52` %. Database validation, import mapping, and persistence of both fields are **Needs verification**; without them the UI cannot reliably recover whether a legacy import was originally a 20-/30-l recipe.
- Temporary scaled copies additionally carry client-only `plannedVolume` and `plannedBrewhouseEfficiency`; these are not part of `BeerDTO` and are never persisted to the recipe database. Selecting a recipe initializes the plan volume from `referenceVolume` and the plan efficiency from the current equipment default of `52` %, not from the stored recipe efficiency.

- Identity/display: `id`, `name`, `type`, `color`, `description`, `rating`.
- Metrics: `alcohol`, `originalwort`, `bitterness`, `mashVolume`, `spargeVolume`, `cookingTime`, `cookingTemperatur`.
- New recipes initialize `cookingTemperatur` to `100` °C in the recipe UI. Existing and imported values are preserved. The read-only `Kochen` row derives its display from this top-level form value; the persisted fixed step is synchronized from it only when the existing recipe DTO is submitted.
- Production steps: `fermentation: FermentationSteps[]` where `procedureType` classifies mash steps as `RAST` or `DECOCTION`; freely configurable steps have a UI-generated stable UUID `stepId`, and every decoction references exactly one normal rest through `relatedRastId`. Legacy `CONFIRMATION_HOLD` steps without a procedure type normalize to `DECOCTION`; missing legacy IDs are generated in the UI model and a missing decoction reference is migrated only to the last preceding RAST. Step `type` remains the display name.
- Recipe-editor mash plans defensively contain exactly one each of the fixed `Einmaischen`, `Abmaischen`, and `Kochen` steps. `Einmaischen` and `Abmaischen` carry temperature but no UI-generated `time`; whether the database/backend accepts an omitted `time` for these persisted fixed steps is **Needs verification**.
- Recipe-editor validation requires every normalized `DECOCTION` to have a `relatedRastId` that resolves to the `stepId` of an existing non-fixed `RAST`. Choosing the relationship repositions the decoction directly after its rest (after already-associated decoctions), while retaining stable IDs and relative decoction order.
- Ingredients: `malts`, `wortBoiling.hops`, `fermentationMaturation.yeast`, optional `additionalIngredients`.

`BeerDTO` differs from `Beer` for submission: `fermentationSteps` instead of `fermentation`, ingredient DTOs, and nullable `wortBoiling`/`fermentationMaturation`.

## Production recipe (`BrewingData`)

The PI/control payload is:

- Brew-session metadata: `beerId` is the persisted base recipe ID; `plannedVolume` (liters) and `plannedBrewhouseEfficiency` (percent) describe the exact temporary scaling used for this brew.

- `MashdownTemperature`: from recipe step `Abmaischen.temperature`.
- `MashupTemperature`: from recipe step `Einmaischen.temperature`.
- `CookingTemperature`: from `beer.cookingTemperatur`, with UI fallback `99` °C only when the stored cooking temperature is missing or invalid.
- `CookingTime`: from `beer.cookingTime`.
- `Rasten`: normalized fermentation steps excluding fixed process step types `Einmaischen`, `Abmaischen`, and `Kochen`. Normal rests are sent with `stepId` and `procedureType: RAST`; decoctions use `stepId`, `relatedRastId`, `procedureType: DECOCTION`, and `executionMode: CONFIRMATION_HOLD` and omit both `temperature` and `time`. Control-side resolution of `relatedRastId` to the referenced RAST temperature **Needs cross-repository update**.

Validation rejects missing/non-positive mash-in, mash-out, and rest temperatures and timed rests without `time > 0`; missing/invalid top-level cooking temperature is not rejected and maps to the UI fallback `99` °C.

## Brewing runtime status

Runtime status is normalized into process state, current step, temperature, hardware, waiting, and error groups. UI behavior depends on:

- `alarms`: a normalized list of `{ type, active }` control alarms. A missing legacy field becomes `[]`. The desktop production UI evaluates only an explicitly active `EQUIPMENT_ALARM`, shows it in the existing modal system, and prioritizes its text in the existing header status display; unknown alarm types remain ignored.

- `process.state`: controls active/finished/aborted/error labels and polling termination.
- `currentStep.phase`: drives labels, hop reminders, mobile type display, and process display.
- `currentStep.mode`: distinguishes heating, holding, timer, waiting, finished/error.
- `currentStep.index`: highlights process list step.
- `currentStep.name`: progress display label.
- `currentStep.elapsedTime`: cooking-phase hop reminders.
- `elapsedTime`, `currentStep.duration`, `currentStep.elapsedTime`, and `currentStep.remainingTime`: duration/progress/countdown values in seconds.
- `temperature.current`/`target`: gauges and mobile display.
- Realtime Socket.IO snapshots provide physical heater feedback, agitator output, alarms, and temperature-sensor health; disconnected snapshots are stale/unknown.
- `heating.followsDecoction`: marks the main-mash heat-up directly after a decoction so Production presents the return phase instead of an ordinary heat-up.
- Heater activity is not part of the REST process model. The UI uses only the connected Socket.IO `heating-running-changed` snapshot for the physical heater state.
- `waiting.waitingFor`/`canConfirm`: central inline confirmation content and confirm endpoint mapping for desktop and mobile. `MASHING_OUT_CONFIRMATION` uses the existing `Confirm/Mashup` control confirmation value. Generic or unknown waiting values are displayed without an action button.
- `DECOCTION_RETURN_CONFIRMATION` asks for the completed return of the decoction and maps exclusively to `POST /Confirm/DecoctionReturned`.

## Finished brew (`FinishedBrew`)

Fields: `id`, `name`, `startDate`, nullable timezone-bearing `fermentationStartedAt`, optional `fermentationActions`, optional `endDate`, `liters`, `originalwort`, nullable `residual_extract`, `note`, `active`, optional `beer_id`, `state`, optional `brewValues`. `startDate` is historical/calendar metadata and is never an automatic substitute for `fermentationStartedAt`.

`state` values are `WAITING_FOR_FERMENTATION`, `FERMENTATION`, `DIACETYL_REST`, `COLD_CRASH`, `MATURATION`, and `FINISHED`. Waiting precedes the explicit fermentation start. The four fermentation phases can be revisited or skipped manually; `FINISHED` is terminal. Additions remain separate recipe actions.

## Ingredients

- `Hops`: `id`, `name`, `type`, `alpha`, `description`.
- Recipe hop entries reference master data by `id`, may contain an optional `name`, and keep brew-day `additionTime`/`timeUnit` separate from optional `DRY_HOP` action fields. Action fields are `actionId`, `triggerType`, `triggerValue`, `triggerUnit`, `contactTime`, and `contactTimeUnit`; non-dry-hop usages contain none of them. BRAUHAUS v2 imports are interpreted by BeerDataStore and returned to this UI in the canonical model. Brauhaus2 has no BRAUHAUS recipe exporter; its PDF exports are presentation documents only.
- `Malts`: `id`, `name`, `description`, `ebc`; recipe malt references master data by `id`, may contain an optional `name`, uses uppercase `EBC`, and has `quantity`.
- `Yeasts`: `id`, `name`, `description`, `temperature`, `type`, `evg`; recipe yeast references master data by `id`, may contain an optional `name`, and uses `EVG`, `temperature`, `type`, and `quantity`.
- `AdditionalIngredient`: `id`, `name`, optional `description`; recipe additional ingredient has `quantity`, `unit`, `phase`, optional `time`, `timeUnit`, `description`.

Needs verification: backend/database canonical casing for malt `ebc` vs recipe malt `EBC`, yeast `evg` vs recipe yeast `EVG`, and hop `alpha` string vs number.

## Brew recovery

`BrewRecoveryState` belongs to `productionReducer`, alongside controller lifecycle state. It contains the authoritative `available` flag and optional `BrewRecoveryEnvelope`, plus UI command flags (`resumePending`, `discardPending`), a controlled error, and a monotonically advancing local `requestGeneration`. The generation prevents a delayed REST result from changing state after a newer socket lifecycle snapshot. The envelope reuses `BrewSession` rather than duplicating its scaling contract and contains a deliberately small saved-status projection (`process`, `currentStep`, `waiting`, `heating`) plus ISO `updatedAt`. Recovery timing values are immutable snapshot seconds; the UI does not advance them locally.

## Fermentation records (#249)

`FinishedBrew` remains the beer/batch identity and status model; no parallel beer entity or status machine is introduced. Unified measurements reference `FinishedBrew.id` and may contain beer temperature, ambient temperature, and Plato. Their `MANUAL | SENSOR` source is provenance only; it does not change measurement semantics or manual-entry availability. Sensor measurements remain a separate model only for sensor-specific values such as blubbs. BeerDataStore owns records and actual timestamps. Brauhaus2 displays them and sends explicit user commands. Sensor availability never implies that fermentation ended. Displayed alcohol and attenuation are approximate and never trigger status changes.

Fermentation presentation labels are UI-only projections: `DRY_HOP` is shown as `Hopfen`, `ADDITIONAL_INGREDIENT` as `Zutat`, and technical amount/time units are localized. Trigger/status enums and timestamps remain unchanged. No additional persisted presentation model or fermentation state is introduced.

Recipe actions have identity independent of ingredient master data: `actionId` is preserved when editing, while `Hop.id` and `AdditionalIngredient.id` remain master-data IDs. The canonical trigger fields are `triggerType`, `triggerValue`, and `triggerUnit`; optional contact fields are `contactTime` and `contactTimeUnit`. Leaving a recipe-action-capable usage/phase removes all six fields, so returning creates a new action identity when a trigger is selected.

## Individual fermentation guidance (#94)

Four backend-owned concepts remain distinct:

- `FermentationRecipe` is the immutable recipe snapshot for the batch; `phases: null` means the basis is unknown, while `[]` means it is known to contain no phases.
- `FermentationPlanEntry[]` is the replace-all plan for one finished brew. A plan entry has `state`, required `targetTemperature`, nullable/optional `plannedDurationDays`, and nullable/optional `note`. `targetTemperature: null` is valid for a primary fermentation entry with a positive duration.
- `FermentationPhaseHistory[]` is actual execution. Each run has its own numeric ID, lifecycle state, start/end timestamps, original nullable target and planned duration, nullable note, nullable backend duration, and chronological target-temperature changes. Repeated states are separate runs.
- `FermentationJournalEntry[]` is personal observation data with an observation instant and optional concrete phase-run relation. It is not phase history and never drives lifecycle state.

`PhaseParameters` customizes one manually started run. Missing properties inherit plan values; explicit null is an intentionally unknown value. The UI phase card is derived display state only: at most one card per phase, with repeated-run count and aggregated known duration. A skipped label is shown only when terminal completion plus a known recipe basis makes the absence demonstrable; incomplete legacy history does not create inferred skips.

Recipe `FermentationMaturation` adds nullable/optional phase temperatures and durations. Optional-phase absence is not represented by synthetic zeroes. The finished-brew plan is never written back to this recipe model.

## Coordinated water lifecycle corrections

See [Water filling lifecycle](water-filling-lifecycle.md). Brauhaus2 consumes additive controller
state/reason/error/fillId/mode fields, sends optional mode metadata, and confirms
explicit OFF through FillWaterStop and WaterStatus. STARTING is pending, partial
closure is not recipe completion, and zero required Nachguss allows Hauptguss.
Existing endpoints, liter units and acknowledgement bodies remain compatible.
Deployment and real-hardware calibration remain **Needs verification**.


## Current realtime optimization contract

The coordinated implementation supersedes older polling/time/revision descriptions.
See [Realtime communication optimization](realtime-optimization.md) for
independent process/telemetry/water/time streams, exact water values with a 0.1 L
publication threshold, 15 s general and active 2 s water heartbeats, HTTP fallback,
retained local HTTP-failure stopping, shared performance.now() display projection,
and monotonic controller duration timing. No hardware regulation, pulse/cutoff,
database or fermentation contract is changed. Target-Pi validation remains
**Needs verification**.


## Cumulative production temperature timeline

See [Consistent production temperature timeline](temperature-timeline.md) for the
coordinated additive clock, physical acquisition history, cursor replay, local
persistence, recovery identity and versioned archive contract. Existing local
`elapsedTime` fields retain their meaning. No deployment or product database
migration is performed. Target-Pi rendering, disk latency and real sensor behavior
remain **Needs verification**.
