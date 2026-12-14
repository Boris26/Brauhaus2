# Data flow

## Finished-beer bubble activity

The finished-beer measurement view owns independent temperature and activity ranges, each defaulting to 6 hours. Only activity selection changes the activity request; temperature selection filters cached measurements. Both share the display clock and domain calculation. Activity reads are coalesced per brew: at most one HTTP read and one latest trailing request. Range changes require a complete range read; reconnect/legacy invalidations use the last REST-confirmed activity ID when available. REST uses inclusive `from` and optional `afterId`, without `to`: otherwise a temporarily future-dated lower-ID window could be skipped by a higher recovery cursor. The common visual domain excludes future/out-of-range points. Failure keeps existing data and exposes retry even for an empty cache.

Each returned window supplies both the bubble count and its optional average differential pressure. The single chart maps the shared `windowEndedAt` to Blubbs/min on its left Y-axis and `averagePressureDeltaPa` in Pa on its right Y-axis. No second request, state collection, temporal merge, or fermentation interpretation is introduced; optional display-only pressure smoothing uses a trailing five-value mean with a 0.1 Pa deadband, while raw mode preserves the stored mean; missing legacy pressure remains a gap while measured zero and negative values remain numeric points.

The single line chart combines windows from every returned `deviceId`, orders them by `windowEndedAt`, and computes Blubbs/min using each row's own `windowSeconds`. A returned zero count remains a zero point. Existing visual gap markers remain presentation-only and carry null for both series, so a gap is distinct from a measured zero. Invalid timestamps, non-finite values, and non-positive window durations are defensively excluded rather than interpreted.

## Running BrewSession restoration

The existing Socket.IO transport maps the payload-free `brew-session-running` event to `BREW_SESSION_RUNNING_RECEIVED`. A production epic then reads `GET /api/controller/BrewSession`, reuses a matching beer from Redux or refreshes recipes through `BeerRepository.getBeers()`, and reconstructs the temporary plan with `BeerRecipeScaler` from `plannedVolume` and `plannedBrewhouseEfficiency`. Only after successful reconstruction does it set both `selectedBeer` and `beerToBrew` and dispatch `START_POLLING` when no poll is already active. This recovery path never posts a recipe or sends a brewing start command.

## Recipe import

The recipe editor opens a format/file dialog. The user selects `BRAUHAUS` or `MMUM`; `BRAUREKA` is not offered. The UI reads the file with `File.text()`, accepts only a syntactically valid JSON object, and passes that object unchanged as `recipe` in `{ format, recipe, idempotencyKey, ingredientMappings? }` to `POST /api/database/importbeer`. The backend owns all source interpretation and persistence. The `RecipeImportResult.recipe` response flows through `ADD_IMPORTED_BEER` into the list/editor, while warnings, non-exact mappings, and created master data remain available for a user notice. Structured errors keep the dialog open. See `recipe-import-v2.md` for the audit.

BeerDatabase 2.x returns `RecipeImportResult`, including `replayed`; a replay is handled as a successful, non-duplicating import.

## Startup flow

- `src/index.tsx` dispatches `ApplicationActions.setTheme(resolveInitialTheme())` before rendering.
- `App` chooses mobile or desktop by viewport width.
- Desktop `Index` dispatches backend availability polling on mount.
- `App` is also the global UI owner of a connected `HEATER_STUCK_ON` alarm. When the app-lifetime realtime alarm snapshot contains the active alarm, the same non-dismissible safety dialog overlays whichever view is currently rendered, including mobile/controller mode and Settings.

## Recipe/database flow

- Main view dispatches `BeerActions.getBeers(true)` on mount.
- Beer epics call `BeerRepository.getBeers()` (`GET beers`).
- `beerDataReducer.GET_BEERS_SUCCESS` stores the list and selects the last returned recipe as `selectedBeer`.
- Table sorting is client-side on `name`, `type`, `color`, or `alcohol`.
- Selecting a row stores `selectedBeer`; clicking brew stores `beerToBrew`.
- Recipe-detail scaling initializes every selected recipe with its `referenceVolume` and the equipment plan default of `52` % SHA, then derives volume from `targetVolume / referenceVolume` and malt efficiency from `referenceBrewhouseEfficiency / targetBrewhouseEfficiency`. This initial plan is calculated immediately, including equipment-based water values. The scaled copy remains only in `selectedBeer`; the persisted entry in `beers` is unchanged. Clicking brew for that selected row stores this scaled copy as `beerToBrew`, so production and shopping-list consumers use the planned quantities rather than the original recipe.

Needs verification: backend ordering of `GET beers`, because the UI treats the last item as default selection.

## Ingredient master-data lists

`IngredientsFormPage` loads `malts`, `hops`, `yeasts`, and `additionalingredients` on mount. The list epics pass every record with a valid ID to Redux in API order. The connected page maps each complete list to table rows. A successful create triggers a fresh GET for that category. Only the latest GET can update the list, so an older response cannot overwrite the refreshed list after a create.

The ingredient page sits directly in the height-bounded app shell and uses the existing `PageLayout` for page scrolling. Each ingredient category can be opened and closed independently; malt is initially open. Each table has its own viewport-bounded, keyboard-focusable scroll area with vertical and horizontal scrolling. All rows remain in the DOM, including those beyond the visible portion of a long list.

## Production start flow

- Production view reads `beerDataReducer.beerToBrew` as `selectedBeer`.
- `mapBeerToBrewingData(selectedBeer)` extracts Einmaischen and Abmaischen temperatures, cooking temperature/time, and normalized timed/decoction steps. It emits explicit `RAST`/`DECOCTION` procedure types and upgrades legacy `CONFIRMATION_HOLD` steps to `DECOCTION`. Missing or invalid top-level cooking temperature is replaced with `99` °C in the UI mapping before sending control data.
- On success, `SEND_BREWING_DATA` posts `BrewingData` to `POST Recipe/` and expects HTTP 201. Recipe submission and the following `StartBrewing` call are one non-idempotent command lifecycle; repeated submit actions are ignored while that lifecycle is pending.
- After recipe submission, the UI calls `StartBrewing` with the connected default-namespace Socket.IO SID in the optional `X-Socket-ID` header. Only a successful controller response emits `START_POLLING`; `startPollingEpic$` owns the single `/Status/` loop and ignores repeated starts while it is active.
- Mounting or unmounting desktop/mobile Production never starts or stops process polling. A remote, refreshed, or reconnected client instead receives `brew-session-running`, restores `GET /BrewSession`, reconstructs the scaled beer, and emits `START_POLLING` when no poll is active.
- Temperature, sensor health/ID, heater output, agitator output, and alarms remain available without a brew through the app-lifetime Socket.IO connection. A new/reconnected controller snapshot `temperature-sensor-state-changed` replaces the global sensor snapshot; disconnect clears it as unknown. Production does not issue the legacy temperature REST read on mount.
- If successful, UI posts `Command/StartBrewing:""` and then begins status polling.

## Runtime status polling flow

- Poll interval is 1000 ms after start brewing.
- Each `GET Status/` response is passed through `normalizeBrewingStatus`.
- The normalizer carries the response's `alarms` list into `BrewingStatus.alarms` and defaults a missing legacy node to `[]`.
- The desktop production UI continues to derive a regular active `EQUIPMENT_ALARM` for its local production modal. Dismissing that modal is local presentation state for the current continuous equipment-alarm cycle and does not dispatch an action or call an API.
- `HEATER_STUCK_ON` is not locally dismissible in Production. Its connected realtime snapshot is handled by the app shell, which renders one global modal across all views. The modal calls only `POST /Safety/Heater/Reset`, disables repeat reset while the request is active, keeps displaying any reset error, and remains open until a later global alarm snapshot confirms that `HEATER_STUCK_ON` is no longer active.
- Normalized status is stored in `productionReducer.brewingStatus` and in `dataCollector`.
- Polling stops when normalized process state is `FINISHED`, `ABORTED`, or `ERROR`.

Production's temperature gauge, current-step heading, heat-up detail, and decoction
notice share `getTargetTemperature` in `utils/brewingStatus/selectors.ts`. A finite
controller target has priority, including explicit zero. Missing/invalid targets
use recipe data only for an ACTIVE process with a matching positive control step
index, phase, and active mode. Decoctions use the uniquely linked RAST temperature
through `relatedRastId`; they never use their own stale temperature. Recipe-step
generation is shared in `utils/brewingStatus/processSteps.ts`. The list's visual
first-row fallback cannot supply a target. This is a display projection only;
it does not change normalized controller status, collected measurements, commands,
polling, Celsius units, or the gauge's existing colors and ±1 °C green band.

Automatic water filling follows the same at-most-once-while-pending rule: another `START_WATER_FILLING` is ignored until the active controller command and its water-status polling lifecycle finish.

## Production agitator configuration flow

- Production applies speed, interval, and mode edits as local drafts immediately. `PUT /Agitator/Config` is command-only; HTTP success does not confirm or replace controller state.
- The complete `agitator-state-changed` Socket.IO snapshot remains authoritative and is received by every client, including the client that sent the command. A local field draft is removed only when the snapshot contains the requested value; unrelated or older snapshots update confirmed state without making the edited value jump backwards.
- Normal configuration requests do not globally disable the agitator controls. The existing 300 ms speed debounce still coalesces slider movement before sending the complete desired configuration.

## Availability polling

- `CHECK_IS_BACKEND_AVAILABLE` starts a 20000 ms interval with an immediate first check.
- It calls `GET Available/` on the PI/control base URL, not the database URL.
- Result is displayed in the header as `Backend: Online/Offline`.

## Water filling flow

See [Water filling lifecycle](water-filling-lifecycle.md). Main/sparge/manual
quantity controls share the bounded controller command, with explicit mode
metadata. The water epic continues through STARTING, processes terminal
state/reason and measured liters, and attempts a physical stop on read failure
or maximum duration. Explicit OFF is ordered after an in-flight start and waits
for controller confirmation. Partial/error fills do not complete recipe gates.


## Confirm/waiting flow

- Normalized status fields `process.state`, `currentStep.mode`, `waiting.waitingFor`, and `waiting.canConfirm` feed a central confirmation view model. On desktop it is rendered inline in `Aktueller Schritt`; on mobile the same model provides the inline action and confirm button. Regular control confirmations no longer open a modal.
- UI maps only concrete waiting reasons to confirm endpoints:
  - `IODINE_TEST` -> `Confirm/Iodine`
  - `MASHING_IN_CONFIRMATION` -> `Confirm/Mashup`
  - `MASHING_OUT_CONFIRMATION` -> `Confirm/Mashup`
  - `BOILING_CONFIRMATION` -> `Confirm/Boiling`
  - `COOKING_CONFIRMATION` -> `Confirm/Cooking`
  - `DECOCTION_CONFIRMATION` -> `Confirm/Decoction`
  - `DECOCTION_RETURN_CONFIRMATION` -> `Confirm/DecoctionReturned`
  - `USER_CONFIRMATION`, `NONE`, or unknown waiting reasons do not send a confirm command. `Wait` may be displayed as a status, but the UI must not call `Confirm/Wait`.
- During the return phase after a decoction, `heating.followsDecoction` selects return-specific Production copy. Heater activity is absent from REST and is driven exclusively by a connected `realtimeState.heatingRunning === true` Socket.IO snapshot; missing or disconnected snapshots are unknown and never show flames.
- `USER_CONFIRMATION` and unknown waiting reasons remain visibly marked as waiting inline but do not render a confirmation button.

## Hop reminder flow

- Production view computes reminder times from selected recipe hops as `(selectedBeer.cookingTime - hop.additionTime) * 60`.
- During `COOKING`, it compares `brewingStatus.currentStep.elapsedTime` to those second offsets and shows a non-blocking inline reminder with the hop name once per offset. Control waiting confirmations have priority over this reminder.
- This means `hop.additionTime` is assumed to be minutes before the end of boil, and `currentStep.elapsedTime` is assumed to be seconds elapsed in the cooking phase. Needs verification.

## Finished-brew completion flow

- When normalized process state becomes `FINISHED`, UI shows a finish dialog.
- Confirming stops polling and creates a `FinishedBrew` with generated UUID, selected beer name/id, date, default metrics, state `FERMENTATION`, active `true`, and `brewValues` JSON from `dataCollector`.
- It posts this through finished-brew repository via beer epics.

## Operational settings and heater-safety flow

Settings mount performs one `GET /Settings` for all four operational sections. Each section owns a draft; only finite, non-empty numeric input can be submitted. Saving sends the complete selected section to `PUT /Settings/{section}` and replaces only that confirmed section with the response. There is no optimistic persistence and no redundant post-save GET.

Heater-safety reset is intentionally not a Settings-page action. Settings exposes only the persistent `heaterSafety` configuration values. Runtime latch ownership is global: `alarm-state-changed` remains the live source for `HEATER_STUCK_ON`, the app shell performs `POST /Safety/Heater/Reset`, and a failed request leaves the global modal visible. The normal brew-start guard continues to reject an active realtime `HEATER_STUCK_ON`. Sensor ID/health remain read-only values from the existing shared Socket.IO snapshot.

## Interrupted brew recovery

1. The app-lifetime, shared Socket.IO connection receives `brew-recovery-state-changed`; Redux replaces the complete recovery snapshot and the app shell shows the route-independent dialog.
2. Resume validates the saved BrewSession, resolves the Beer from Redux or `BeerRepository.getBeers()`, applies `BeerRecipeScaler.scale()`, and calls `mapBeerToBrewingData()` before one serialized `POST /BrewRecovery/Resume` command. It does not send `/Recipe/`, `StartBrewing`, or `START_POLLING`.
3. The controller broadcasts recovery false to all clients. Its separate `brew-session-running` lifecycle signal clears stale recovery locally, then the established restore flow reads `GET /BrewSession`, reconstructs selectedBeer/beerToBrew, and starts the single exhaust-mapped poll.
4. Discard first requires an explicit destructive confirmation and then sends one serialized `DELETE /BrewRecovery`; local success closes the initiator while the socket false snapshot synchronizes peers. Failures preserve the snapshot and dialog.
5. Each accepted local command increments a recovery request generation. A changed socket snapshot, `brew-session-running`, or successful local discard advances it again, so a delayed HTTP success/failure from an older generation is ignored. An identical socket snapshot is reducer-idempotent and does not cancel the active intent.

## Fermentation data (#249)

At production completion, `Production` uses the selected, already scaled `Beer` plan. It selects `DRY_HOP` hops and `FERMENTATION` additional ingredients, resolves their display names from ingredient master data, and copies their scaled quantities and recipe trigger/contact metadata into the `FinishedBeer.fermentationActions` create snapshot. The create request starts in `WAITING_FOR_FERMENTATION` with `fermentationStartedAt: null`; no scheduler, gateway call, notification, or automatic fermentation-start command is involved.

On the fermentation detail page, a confirmed manual start dispatches `START_FERMENTATION`. The beer epic serializes commands per finished-beer ID and calls bodyless `POST finishedbeer/{id}/start-fermentation`. `START_FERMENTATION_SUCCESS` replaces that exact Redux list item with the canonical backend response, including its backend-owned `fermentationStartedAt`; failure only clears the pending flag and uses the existing lifecycle error dialog, leaving the prior lifecycle record unchanged.

The phase dropdown and phase detail dialog dispatch the existing full-record `PUT finishedbeer` update; the reducer adopts only the canonical response, while failure retains the old status. On a successful change across the active-fermentation boundary, the UI refreshes `GET fermentation/devices` and the affected cached brew's `recipe-actions` because backend due projections depend on state. Measurements, charts, and socket connections are not reloaded. Sensor assignment is preserved between the three active phases, closed by BeerDataStore on maturation or finish, and never automatically restored by the UI.

Finished-beer detail/dashboard → Redux action → fermentation epic → `FermentationRepository` → BeerDataStore. A load combines recipe actions and the unified measurement history from their per-finished-beer routes with the device read. Beer temperature, ambient temperature, and Plato flow exclusively from `/measurements` into one Redux history; the UI does not merge temperatures from `/sensor-measurements`. The redundant sensor-measurement route is not loaded; sensor-specific blubb/pressure data uses `/bubble-activity`. A successful manual measurement appends the canonical POST response, while assignment commands reload backend truth. Action completion instead places the canonical `FermentationAction` returned by the existing completion endpoint directly into the loaded aggregate, so the UI does not wait for another read. Reducers never optimistically claim domain success. Sensor hardware communicates with BeerDataStore, never Brauhaus2.

Before the dedicated action read completes, the detail presentation can use the embedded `FinishedBrew.fermentationActions` batch snapshot. Once `GET fermentation/beers/{finishedBeerId}/recipe-actions` has loaded, that canonical runtime result wins, including an explicitly empty array and action completion updates.

Both the compact finished-beer detail and each existing finished-brew table row link to `/finished-brews/{encodedFinishedBeerId}/measurements`. The route resolves the existing `FinishedBrew.id`, restores the finished-brew list only for direct entry, and reuses `FinishedBrewDetails` in measurement mode. That shared component remains the single owner of the fermentation aggregate load, so opening the analysis view does not introduce a second measurement-loading path or endpoint. Current values are selected independently from the unified measurement history; completed action markers use only backend `completedAt` timestamps.

## Individual fermentation guidance and journal

On dashboard entry, one keyed guidance action starts four independent reads for recipe snapshot, plan, actual phase history, and journal. Each request resolves into `loaded` or `error`; one missing endpoint does not erase the other successful resources. RxJS `switchMap` cancels adoption of an older read for the same finished-beer ID, while reducer keys prevent a delayed response for another selected brew from replacing the visible brew's state.

Plan editing sends the complete displayed array through one exhaust-mapped PUT. The reducer does not update optimistically and replaces its plan only with the canonical response. “Nur einplanen” uses only this path. “Hinzufügen und starten” uses only the lifecycle command with `phaseParameters`; it does not claim that a plan write and a lifecycle write are atomic.

The phase detail footer offers “Starten” for an eligible phase and “Erneut starten” for a phase with a closed run. The new run's temperature, duration in days and comment use the same editor and validation as the dropdown and are prefilled from the individual plan. Starting sends only the lifecycle command with `phaseParameters`. The detail dialog keeps the draft on failure and closes when the canonical brew response confirms the target phase.

Successful lifecycle PUT/start responses update the canonical finished brew and request only current phase history when that guidance resource is cached. Existing measurement histories, journal entries, device lists, charts, and sockets remain untouched unless the pre-existing active-boundary rules require device/action refreshes. Target-temperature and phase-note writes patch only the selected run from the canonical response. Journal create/update/delete patch only the keyed journal and sort observations newest first.

Journal dialogs convert the selected local date and time to ISO-8601 with the browser's explicit current offset. They never derive phase changes. Recipe, plan, actual run, and journal values are rendered as separate facts; null durations/temperatures remain unknown and are never coerced to zero.

## Fermentation gateway live status

1. At app-shell startup, the UI independently opens the native same-origin WebSocket `/api/fermentation/ui` while retaining the existing BrewmasterController Socket.IO connection.
2. A gateway snapshot completely replaces `fermentationReducer.sensorsByDeviceUid`; a status-change message replaces only the entry identified by `deviceUid`.
3. Redux derives a persistent header warning for gateway disconnect, assignment, sensor connectivity, or BeerDataStore integration errors. Identical state does not create toasts or dialogs.
4. Sensor status changes update transient connectivity state without reloading fermentation history. Persisted-record gateway messages append canonical measurements and bubble windows directly.
5. Disconnect uses bounded backoff (2, 5, 10, 20, then at most 30 seconds), reset after open. App unmount closes only this gateway socket.

## Manual fermentation-sensor assignment

The FinishedBeer measurement view obtains the registered device list through BeerDataStore `GET fermentation/devices`. The BeerDataStore wire field `assignment` is mapped to the UI model's `activeAssignment`; `assignment: null` becomes `activeAssignment: null`. A device's mapped `activeAssignment.beerId` is the canonical assignment truth: only a device whose active assignment points to the open `FinishedBrew.id` is shown as assigned, and only devices without an active assignment are offered as free. The independent gateway entry in `fermentationReducer.sensorsByDeviceUid` supplements that device solely with online/runtime state (and a fallback display name); its optional `beerId` is never assignment truth.

The optional nullable device `firmwareVersion` is mapped from the same response and shown in the assigned sensor details. Existing device-list refreshes replace the cached device data, including firmware versions, without extra requests or timers.

The Version page independently loads `GET fermentation/devices` once when opened and displays the firmware of each registered device, including unassigned devices. Missing or null firmware is shown as `–`; the stable device UID is shown as read-only secondary information. Empty lists and request failures have separate states. It adds no polling.

Manual assignment flows from UI → Redux → fermentation epic → `POST fermentation/devices/{encodedDeviceUid}/assignment` with exactly `{ beerId: finishedBeerId }`. Manual separation first uses the shared confirmation dialog, then flows through Redux and its epic to `DELETE fermentation/devices/{encodedDeviceUid}/assignment`; BeerDataStore ends the assignment and coordinates the gateway stop. Both successful commands trigger a fresh aggregate load, including the BeerDataStore device list, rather than creating optimistic assignment state. Separating a sensor does not delete measurements, device data, or assignment history.

## Incremental fermentation updates

The detail mount owns one initial aggregate load. Persisted measurement and bubble-window socket payloads merge idempotently; measurements received during the initial read are buffered and a later REST snapshot cannot erase live records. Temperature recovery sends both `afterTimestamp=<createdAt>` and `afterId=<id>` from the last successful REST response, never from the acquisition-sorted/live collection. Empty histories use an initial read; still-loading aggregates finish before recovery starts. Recovery begins on the gateway subscription snapshot, not the WebSocket open callback. HTTP failures remain visible and retryable; rejected cursors trigger one visible complete-read fallback. Activity uses its selected-range ID cursor or selected-range fallback. Legacy measurement/activity invalidations trigger those same targeted paths. Manual/On-demand responses and socket deliveries deduplicate by canonical identity.

STATE invalidates the brew list, device assignments and loaded guidance (phase history, target changes, plan and journal). Guidance reads wait for local writes and compare per-resource confirmation revisions before adoption; canonical journal/temperature-change write responses upsert to avoid duplicates when an external read already contains them. Capability events update caches and the current sensor snapshot supplies authoritative available capabilities. Device refreshes wait for pending aggregate loads to avoid an older initial snapshot overwriting the fresh assignment read.

Both charts receive the identical `{from,to,ticks}` derived from current browser time, use the same margins/axis widths, and retain axes when a series is empty. The clock moves every 30 seconds without polling full histories. Pressure renders the stored aggregate unchanged, without the former additional five-point average/0.1 Pa deadband; the UI states this explicitly. Line breaks use rendering-only rows without numeric measurement fields, and a fixed two/three line series keeps processing linear in history length. Marked bubble windows are isolated and labelled with active duration; legacy gaps do not imply exact known pause times.

On-demand temperature requests use the assigned capable device and a current registered gateway status; they do not depend on the sensor's measurement runtime state. If REST assigns the device to this brew but the gateway explicitly reports a different `beerId`, the UI shows “Zuordnung wird bestätigt”, hides the foreign runtime and disables on-demand until confirmation. Missing legacy gateway `beerId` remains compatible. One request per sensor is active at a time, and success appends the canonical measurement through the same ID-deduplicating reducer path as live data. The UI accepts both `FERMENTATION_MEASUREMENT_RECORDED` and the inspected gateway's `FERMENTATION_MEASUREMENT_CREATED`; no page reload, new polling, or lifecycle command is involved. Failures are displayed inline and a subsequent manual attempt is allowed.


## Coordinated process realtime migration

The current implementation supersedes the earlier polling-only descriptions:
Socket.IO supplies versioned process snapshots and throttled telemetry; HTTP status
polling runs only while disconnected/unsynchronized. All process inputs share the
reducer acceptance gate. See `docs/codex/interfaces.md`, “Process realtime
communication migration”, for metadata, conditional confirmations, fallback,
collector, flags and compatibility details. No BeerDataStore/gateway changes.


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
