# Interfaces and external contracts

## Database/backend REST endpoints

Base URL: `DatabaseURL` (`/api/database`).

### Bubble activity history

`GET fermentation/beers/{finishedBeerId}/bubble-activity` returns technical windows using `deviceId`, `sequence`, `bubbleCount`, `windowSeconds`, `averagePressureDeltaPa`, `windowEndedAt`, and additive `id` (positive decimal string), `createdAt`, nullable `startsNewSegment`. Pressure is the stored calibrated window mean in Pa, including zero/negative values; missing legacy pressure stays missing. `windowSeconds` is active acquisition time. Optional inclusive `from`/`to` and exclusive persistence `afterId` are supported. UI uses `from` plus a REST-confirmed ID when recovering the same selected range and deliberately omits `to`, so a future-dated lower-ID record cannot be skipped by advancing the persistence cursor. Future points are hidden by the shared chart domain. Range changes read the selected range without a cursor; older servers/empty histories fall back to a visible range read.

The UI plots two technical values from the same window in one chart: `bubbleCount * 60 / windowSeconds` Blubbs/min on the left axis and `averagePressureDeltaPa` on the right Pa axis. It does not coerce missing pressure averages to zero, display `deviceId` or `sequence`, infer missing windows, or derive a fermentation assessment. BeerDataStore remains the source of the stored technical history. Deployment of this additive field and exact DTO is **Needs verification** against the BeerDataStore version deployed behind `/api/database`.

Recipe scaling requires optional numeric `referenceVolume` (liters) and `referenceBrewhouseEfficiency` (percent) on `Beer`/`BeerDTO`. The UI preserves supplied import/existing-recipe values and sends defaults of `10` and `52` for recipes newly created in the UI. Database DTO validation, storage, read-back, and import extraction of the source recipe volume/efficiency are **Needs verification**. Until confirmed, legacy responses without these fields use a compatibility fallback and cannot safely distinguish an originally imported 20-/30-l basis.

| Method | Path | UI use | Payload/response expected |
|---|---|---|---|
| GET | `beers` | Load recipes | `Beer[]` |
| POST | `beer` | Create recipe | `BeerDTO` without `id`, returns `{ id, message, beer: { id } }` |
| PUT | `beer/{id}` | Update recipe | `BeerDTO` with matching `id` or no body id, returns `{ id, message, beer: { id } }`; unknown id returns `404 BEER_NOT_FOUND` |
| DELETE | `beer/{id}` | Delete recipe | no body |
| POST | `importbeer` | Import recipe JSON (Recipe Import V2) | `{ format: 'BRAUHAUS' | 'MMUM', recipe, idempotencyKey, ingredientMappings? }`, returns `RecipeImportResult` with `recipe`, `warnings`, `ingredientMappings`, `createdMasterData`, and `replayed` |
| GET | `finishedbeers` | Load finished brews | `FinishedBrew[]` |
| PATCH | `fermentation/devices/{encodedDeviceUid}` | Set or reset a user-visible sensor alias | `{ displayName: string | null }`, returns the canonical updated fermentation device; `deviceUid` and `deviceName` remain unchanged |
| GET | `config` | Load BeerDataStore configuration for fermentation-action notifications | Includes integer `fermentationActionWarningSeconds >= 0` and integer `fermentationActionReminderIntervalSeconds > 0` |
| PUT | `config` | Partially update BeerDataStore configuration | Sends only changed configuration fields and returns the canonical configuration; both fermentation notification values remain seconds |
| POST | `finishedbeer` | Create finished brew | Complete payload without `id`; backend generates the UUID and returns the created `FinishedBrew` |
| PUT | `finishedbeer` | Update finished brew / change phase | Complete `FinishedBrew` including its existing `id`, optionally plus `phaseParameters`; returns the canonical updated `FinishedBrew` |
| POST | `finishedbeer/{id}/start-fermentation` | Start fermentation manually | bodyless for the unchanged legacy flow or `{ phaseParameters }` for a customized concrete run; returns the canonical updated `FinishedBrew` with server-owned `fermentationStartedAt` |
| GET | `finishedbeer/{id}/fermentation-recipe` | Load immutable recipe guidance snapshot | `{ phases: FermentationRecipePhase[] | null }`; `null` means unknown recipe basis |
| GET | `finishedbeer/{id}/fermentation-plan` | Load batch-specific plan | complete ordered `FermentationPlanEntry[]` |
| PUT | `finishedbeer/{id}/fermentation-plan` | Replace batch-specific plan | complete unique plan array; returns canonical complete array |
| GET | `finishedbeer/{id}/fermentation-phases` | Load actual phase runs | ordered `FermentationPhaseHistory[]` including nullable values and temperature changes |
| POST | `finishedbeer/{id}/fermentation-phases/{phaseId}/temperature-changes` | Change active-run target | `{ targetTemperature }`; returns canonical temperature-change record; closed runs conflict |
| PATCH | `finishedbeer/{id}/fermentation-phases/{phaseId}/note` | Set/delete run note | `{ note: string | null }`; remains valid for closed runs |
| GET | `finishedbeer/{id}/fermentation-journal` | Load personal observations | complete journal array |
| POST | `finishedbeer/{id}/fermentation-journal` | Create observation | `{ observedAt, note, phaseHistoryId? }`; `observedAt` contains an explicit UTC offset |
| PUT | `finishedbeer/{id}/fermentation-journal/{entryId}` | Replace observation | same write DTO; returns canonical entry |
| DELETE | `finishedbeer/{id}/fermentation-journal/{entryId}` | Delete observation | no body |
| DELETE | `finishedbeer/{id}` | Delete finished brew | no body |
| GET | `hops` | Load hops | `Hops[]` |
| POST | `hop` | Create hop | `Hops` |
| PUT | `hop/{id}` | Update hop master data | Body without `id`: `name`, `description`, `type`, numeric `alpha`; returns complete `Hops` |
| DELETE | `hop/{id}` | Delete hop | no body |
| GET | `malts` | Load malts | `Malts[]` |
| POST | `malt` | Create malt | `Malts` |
| PUT | `malt/{id}` | Update malt master data | Body without `id`: `name`, `description`, numeric `ebc`; returns complete `Malts` |
| DELETE | `malt/{id}` | Delete malt | no body |
| GET | `yeasts` | Load yeasts | `Yeasts[]` |
| POST | `yeast` | Create yeast | `Yeasts` |
| PUT | `yeast/{id}` | Update yeast master data | Body without `id`: `name`, `description`, numeric `evg`, numeric `temperature`, `type`; returns complete `Yeasts` |
| DELETE | `yeast/{id}` | Delete yeast | no body |
| GET | `additionalingredients` | Load additional ingredients | `AdditionalIngredient[]` |
| POST | `additionalingredient` | Create additional ingredient | `AdditionalIngredientCreatePayload` |
| PUT | `additionalingredient/{id}` | Update additional-ingredient master data | Body without `id`: `name`, `description`; returns complete `AdditionalIngredient` |
| DELETE | `additionalingredient/{id}` | Delete additional ingredient | no body |

## PI/control REST endpoints

Base URL: `BaseURL` (`/api/controller`), `CommandsURL` (`/api/controller/Command/`), and `ConfirmURL` (`/api/controller/Confirm/`).

| Method | Path | UI use | Success expectation |
|---|---|---|---|
| GET | `/` | Preserved PI root route, not UI-facing availability | `200`, empty JSON body |
| GET | `temperatur/0` | Current temperature fallback | `200`, numeric body |
| GET | `WaterStatus` | Water fill status | `200`, `{ filledLiters, targetLiters, openClose }`; PI control also supports `WaterStatus/` |
| GET | `Status/` | Runtime brewing status | `200`, structured or legacy status |
| GET | `Agitator/Status` | Load current production agitator state; active modes take priority over defaults | `200`, full `{ config, inputs, runtime }` detail status |
| PUT | `Agitator/Config` | Replace agitator configuration | Full `{ mode, speedPercent, runningMinutes, breakMinutes }` payload; success acknowledges only the command, while `agitator-state-changed` confirms controller state |
| GET | `Agitator/Defaults` | Load persistent agitator defaults for Settings and initial Production runtime values | `{ speed, intervalOnMinutes, intervalOffMinutes }` in percent/minutes |
| PUT | `Agitator/Defaults` | Replace persistent agitator defaults without changing runtime | Full `{ speed, intervalOnMinutes, intervalOffMinutes }`; response contains the confirmed configuration |
| POST | `Agitator/Pause` | Pause the selected active mode | `200` success |
| POST | `Agitator/Resume` | Resume the selected active mode | `200` success |
| GET | `Available/` | Availability heartbeat | `200` means available |
| POST | `Recipe/` | Send `BrewingData` | `201` |
| GET | `BrewSession` | Restore the currently running brew after the payload-free Socket.IO signal | `{ beerId, plannedVolume, plannedBrewhouseEfficiency }`; errors including `404` are propagated and do not start polling |
| POST | `Command/StartBrewing:""` | Start brew | `200`, complete canonical brewing status (same contract as `GET Status/`) |
| POST | `Command/FillWaterAutomatic:{liters}` | Bounded water fill; optional JSON `{mode}` | `200`, hardware OK acknowledgement; poll lifecycle |
| POST | `Command/FillWaterStop:""` | Stop manual or automatic water | `200`, hardware OK acknowledgement; confirm closed through WaterStatus |
| POST | `Command/TurnOn` | Heater on using no-value command alias | `200` |
| POST | `Command/TurnOff` | Heater off using no-value command alias | `200` |
| POST | `Command/Speed:{speed}` | Set agitator speed | `200` |
| POST | `Command/AgitatorInterval:""` | Set agitator interval body | `200` |
| POST | `next` | Advance process step | `200`, complete canonical brewing status (same contract as `GET Status/`) |
| POST | `Confirm/{confirmState}` | Confirm concrete waiting state only (`Iodine`, `Mashup`, `Cooking`, `Boiling`, `Decoction`, `DecoctionReturned`) | `200`, complete canonical brewing status (same contract as `GET Status/`); `DECOCTION_RETURN_CONFIRMATION` maps to `Confirm/DecoctionReturned`; UI must not send `Confirm/Wait` |

## Audio REST endpoint

The Settings UI tests the control system's existing logical sounds through `POST /api/audio/test` with JSON `{ "sound": SoundType }`. Supported values are exactly `ALARM`, `WARNING`, `CONFIRMATION`, `REST_FINISHED`, `BREW_FINISHED`, and `SUCCESS`. HTTP 200 returns `{ "success": true, "sound": SoundType }`; invalid input returns HTTP 400 and playback errors return HTTP 500 with `{ "success": false, "error": string }`.

## System REST endpoint

The desktop header sends `POST /api/system/shutdown` without a request body only after explicit confirmation. Any successful HTTP response transitions the UI into its terminal shutdown state; the response message is not used as a control signal. The request is never retried or polled.

## Socket.io

- URL is derived from `BaseURL` by replacing leading `http` with `ws`.
- `WebSocketController` uses `socket.io-client` and subscribes to `overheat`, `brew-session-running`, and all Realtime State Contract events on one shared connection.
- On `overheat`, it calls the configured handler with `{ event: 'overheat', data }`.
- On `brew-session-running`, it calls the same configured handler with `{ event: 'brew-session-running', data }`; `data` may be absent. The UI converts this to `BREW_SESSION_RUNNING_RECEIVED`, loads `GET /BrewSession`, reconstructs the scaled recipe, and starts the existing status poll if it is not already running.
- The production epic maps the controller's structured handler object directly and ignores unknown event names.
- `agitator-defaults-changed` carries the complete persistent `{ speed, intervalOnMinutes, intervalOffMinutes }` snapshot on the same default-namespace connection; it updates Settings without a follow-up GET and remains separate from runtime agitator state.
- The same shared connection reports `connect` as `{ connected: true, socketId: socket.id }` and `disconnect` as `{ connected: false, socketId: undefined }` through the production Redux flow. The Socket.IO ID is transient diagnostic data only; the UI does not persist it or use it as a client/device identity.
- When this client starts a brew, it sends that transient default-namespace SID as optional `X-Socket-ID` on `POST Command/StartBrewing:""`. The header is omitted while disconnected. This lets the controller suppress only the initiating client's `brew-session-running` notification; the successful REST response starts that client's polling instead.

## Normalized brewing status expected by UI

`BrewingStatus` is exclusively the authoritative process model returned immediately when polling starts and then every ten seconds by `GET /Status/`. Timed-step displays may interpolate elapsed and remaining step time locally between responses, but every response replaces that display projection and only the controller can declare step or process-state transitions:

```ts
interface BrewingStatus {
  elapsedTime: number;
  process: { state: 'IDLE' | 'ACTIVE' | 'FINISHED' | 'ABORTED' | 'ERROR' };
  currentStep: {
    index?: number; count?: number;
    phase: 'NONE' | 'MASHING_IN' | 'RAST' | 'DECOCTION' | 'MASHING_OUT' | 'COOKING' | 'COOLING' | 'FINISHED';
    mode: 'NONE' | 'HEATING' | 'HOLDING' | 'TIMER_RUNNING' | 'WAITING' | 'FINISHED' | 'ERROR';
    name?: string; duration?: number; elapsedTime?: number; remainingTime?: number; type?: string;
  };
  temperature: { current?: number; target?: number };
  heating?: { followsDecoction?: boolean };
  waiting: { waitingFor: WaitingFor; canConfirm: boolean };
  error: { code?: string | null; details?: string | null };
}
```

`RealtimeControllerState` is the separate event-oriented hardware, alarm, and sensor model. Heater running feedback, agitator output, alarms, and temperature-sensor health have no polling fallback and are not slowed by the brewing-status interval. Water filling also retains its independent one-second `WaterStatus` poll. Legacy normalization remains only for independent process fields such as temperature, phase, mode, waiting, index, and elapsed time.

## PI/control Web Push endpoints

Additional controller API endpoints expected by the PWA:

| Method | Path | Payload/response expected |
|---|---|---|
| GET | `/push/public-key` | `200 { "publicKey": "<VAPID_PUBLIC_KEY>" }`; never returns the private key |
| POST | `/push/subscriptions` | Browser `PushSubscription` JSON; idempotently stores by endpoint |
| DELETE | `/push/subscriptions` | `{ "endpoint": "..." }`; removes the stored subscription for that endpoint |
| POST | `/push/test` | Sends a test notification to registered subscriptions |

These paths are consumed through the existing relative UI base URL `/api/controller`. Backend implementation, durable storage, and process-state event detection are **Needs verification** in the PI/control repository.

### Realtime State Contract v1

The exact events `heating-running-changed`, `agitator-state-changed`, `alarm-state-changed`, and `temperature-sensor-state-changed` use the existing shared connection. The temperature snapshot is `{ current: number | null, health: 'OK' | 'MISSING' | 'STALE' | 'INVALID_READING' | 'MULTIPLE_SENSORS_FOUND' | 'NOT_CONFIGURED', sensorId: string | null }`. Numeric zero is valid; `null` means that no valid reading exists. Alarm arrays replace rather than merge state. Socket disconnect makes received hardware state stale. The controller sends a fresh temperature snapshot to new and reconnected clients; end-to-end behavior on hardware **Needs verification**.

The Production interval indicator is prepared to consume an optional controller-owned `intervalProgressPercent` (number, clamped by the UI to `0..100`) in `GET Agitator/Status.runtime` and `agitator-state-changed`. The currently confirmed controller contract does not provide a phase position, elapsed duration, or start timestamp. Until the controller supplies and resends this value on connect/reconnect, the UI deliberately renders a static, muted ring instead of starting a local timer. Adding and populating this field in Braumeister is **Needs verification**.

## Operational settings and heater-safety contract (Brauhaus2 #230/#231)

The controller owns all defaults and validation. The UI loads the complete snapshot with `GET /Settings`; no operational value is initialized from a UI default. `GET /Settings/{section}` remains available for `waterFilling`, `audio`, `processSafety`, and `heaterSafety`. A section is replaced with `PUT /Settings/{section}` using its complete payload, and the returned persisted section becomes confirmed UI state without a refetch.

| Section | Complete fields and units |
|---|---|
| `waterFilling` | `pulsesPerLiter` (impulses/liter), `sensorStartDelaySeconds` (seconds) |
| `audio` | `enabled` (boolean), `confirmationRepeatSeconds` (seconds), `alarmRepeatSeconds` (seconds) |
| `processSafety` | `heatingTimeoutMinutes` (minutes), `confirmationTimeoutMinutes` (minutes); zero disables the respective time limit |
| `heaterSafety` | `offGracePeriodSeconds` (seconds), `maxOffTemperatureRise` (degrees Celsius), `riseObservationWindowSeconds` (seconds) |

The controller still exposes `GET /Safety/Heater` and `POST /Safety/Heater/Reset`, each returning `{ state, latched }`; `state` is one of `DISARMED`, `HEATING`, `OVERSHOOT_GRACE`, `MONITORING`, `SUSPENDED`, or `HEATER_STUCK_ON`. The current UI does not use the safety-state GET as a Settings-page status source. Runtime alarm visibility is owned by the connected `alarm-state-changed` snapshot. An active `HEATER_STUCK_ON` opens one non-dismissible app-wide dialog above all desktop/mobile views. Its only action calls `POST /Safety/Heater/Reset`; request failure leaves the dialog open, and successful HTTP response does not hide it locally. The dialog closes only after the controller's global alarm snapshot no longer contains active `HEATER_STUCK_ON`. Settings exposes only the persistent heater-safety configuration and no reset button.

The complete `alarm-state-changed` snapshot may add the independent alarm type `HEATER_STUCK_ON`; it is never inferred from legacy overheat state. Existing `EQUIPMENT_ALARM` behavior is preserved. An active realtime `HEATER_STUCK_ON` blocks a normal brew start.

Push payloads may add backend-owned `severity: 'INFO' | 'WARNING' | 'ALARM'`. The service worker preserves legacy payload behavior when severity is absent and uses browser-supported notification options to make `ALARM` more prominent. It does not infer severity.

The Settings UI intentionally exposes none of the controller infrastructure fields: temperature tolerance/hysteresis, relay timing, buzzer, GPIO/pins/mode/warnings/debounce, host/port/threading, ALSA/player/sound paths, VAPID secrets, or subscription files. Temperature sensor ID is controller-discovered realtime diagnostic data and remains read-only.

## Interrupted-brew recovery (BeerDataStore #40 / Braumeister #146 / Brauhaus2 #246)

The existing default-namespace Socket.IO connection also consumes `brew-recovery-state-changed`. Its replacement payload is `{ available: false, recovery: null }` or `{ available: true, recovery: { version, brewSession, status, updatedAt } }`. `brewSession` uses the existing `beerId`, liter-valued `plannedVolume`, and percent-valued `plannedBrewhouseEfficiency`; recovery status contains only the saved process/current-step/waiting/heating snapshot required for display. Durations are controller-owned seconds.

The control command endpoints are `POST /BrewRecovery/Resume` with normal `BrewingData`, and `DELETE /BrewRecovery`. HTTP success acknowledges a command only. Only the existing `brew-session-running` event confirms that the process runs and triggers `GET /BrewSession` plus the existing status polling restoration.

## Fermentation contract (Brauhaus2 #249 / BeerDataStore #42)

BeerDataStore is the sole persistent source of truth. Brauhaus2 combines `GET fermentation/beers/{finishedBeerId}/recipe-actions` and `GET fermentation/beers/{finishedBeerId}/measurements`; it writes measurements to the matching `/measurements` route and completes/skips actions through `/recipe-actions/{actionId}/complete|skip`. `POST fermentation/beers/{finishedBeerId}/recipe-actions/{actionId}/complete` has an empty JSON body and returns the canonical updated `FermentationAction`; the UI maps that response and replaces only the matching aggregate action immediately. The measurement route is the only read source for beer temperature, ambient temperature, and Plato. Its records use `beerTemperatureC`, `ambientTemperatureC`, `plato`, `source`, optional `sensorId`, and optional `sourceId`; `temperatureC` remains a supported read alias for beer temperature. `source` is display metadata only and never controls editing or rendering. Completion identity is always the pair `FinishedBrew.id` plus `actionId`. The UI does not consume `/sensor-measurements`; `/bubble-activity` is the sensor-specific blubb/pressure history. Their deployed availability is **Needs verification** against the updated BeerDataStore contract.

The direct table navigation and reorganized measurement page do not add or alter an API call. Presentation mappings localize existing `sourceType`, amount-unit, trigger-unit, `completedAt`, and `contactEndsAt` values without changing their wire representations. Chart action markers are restricted to `COMPLETED` actions carrying a parseable backend `completedAt`.

Temperatures are Celsius, Plato values are degrees Plato, timestamps are ISO-8601, and `windowSeconds` is seconds. Server `bubbleRatePerMinute` wins; otherwise the UI derives `bubbleCount * 60 / windowSeconds`. Persisted action states are `PENDING`, `COMPLETED`, and `SKIPPED`; `due` is a backend projection. Error envelopes, online threshold, and device-route deployment **Needs verification**.

## Finished-brew lifecycle and recipe-action additions

Finished-beer state values are `WAITING_FOR_FERMENTATION`, `FERMENTATION`, `DIACETYL_REST`, `COLD_CRASH`, `MATURATION`, and `FINISHED`. Bodyless `POST finishedbeer/{id}/start-fermentation` is reserved for the initial start. Subsequent manual phase changes use the existing complete `PUT finishedbeer` DTO and adopt its canonical response; all four fermentation phases can be revisited or skipped and `FINISHED` is terminal. BeerDataStore may reject stale/invalid writes with HTTP 409 and `INVALID_FINISHED_BEER_TRANSITION`. Unknown state strings are displayed defensively.

The BeerDataStore contract pinned at commit `174c856673cfd9114a76b291be55f207c730c0ba` extends phase history with nullable `targetTemperature`, `plannedDurationDays`, `note`, `actualDurationSeconds`, and chronological `temperatureChanges`. Running duration is a read-only UI projection from `startedAt`; completed duration uses backend `actualDurationSeconds`. Null is never zero. The UI now fetches this history for phase details and refreshes it after a successful lifecycle change. Deployment of this exact backend commit behind `/api/database` is **Needs verification**.

Recipe `fermentationMaturation` additively accepts `diacetylRestTemperature`, `diacetylRestDurationDays`, `coldCrashTemperature`, and `coldCrashDurationDays`. A duration requires its phase temperature. On recipe update, omitted optional fields preserve existing phase guidance; the explicit backend removal form is the phase temperature set to `null` without its duration. Existing recipes without these fields remain valid.

`PhaseParameters` contains independently optional `targetTemperature`, `plannedDurationDays`, and `note`. Omission inherits an existing batch plan value; explicit `null` records an unknown/empty value. Plan entries require a non-null target temperature. `PUT fermentation-plan` replaces the complete array and its response is authoritative. A plan write never changes lifecycle state, phase history, measurements, sensor control, or the source recipe.

Journal write timestamps must contain an explicit UTC offset. Response timestamps are canonical UTC instants. Journal editing and deletion remain allowed after `FINISHED`. Errors use the normal 400/404 envelopes; lifecycle races and closed-run target changes can return HTTP 409 and are shown without optimistic state changes.

Dry-hop and fermentation-phase additional-ingredient DTOs use one Recipe Action Contract: `actionId`, `triggerType`, `triggerValue`, `triggerUnit`, `contactTime`, and `contactTimeUnit`. Trigger types are `TIME_OFFSET | PLATO_THRESHOLD | MANUAL`; units are `MINUTES | HOURS | DAYS | PLATO`, while contact time accepts only the three time units. `PLATO_THRESHOLD` always uses `PLATO`, and `MANUAL` has no value/unit. `Hop.additionTime/timeUnit` is used only by brew-day hop usages; `DRY_HOP` uses Recipe Action fields exclusively. BRAUHAUS v2 is a hard cut: the UI has no mapper, migration, fallback, or local-storage compatibility for older recipe-action fields.

`FinishedBrew.fermentationStartedAt` is the nullable, timezone-bearing canonical basis for `TIME_OFFSET`; it is not inferred from `startDate`. The production-completion workflow sends `null`; setting the actual start instant belongs to the separate start-fermentation workflow. Complete PUT payloads preserve the value unchanged.

`POST finishedbeer` additively accepts `fermentationActions`. Each create entry uses `sourceType`, optional `recipeRelationId`, optional `ingredientId`, `name`, `amount`, `unit`, `triggerType`, nullable `triggerValue`, nullable `triggerUnit`, nullable `contactTime`, and nullable `contactTimeUnit`. Production builds these entries from `DRY_HOP` and `FERMENTATION` ingredient rows in the already scaled brew plan; it never scales the amount again. Runtime response entries additionally carry the BeerDataStore-owned `actionId`, status, due/completion/contact projections. Deployment of this extended create DTO remains **Needs verification** against the BeerDataStore version behind `/api/database`.

Runtime actions retain the API field `actionId` (never silently renamed to `id`) and contain `sourceType`, `name`, `amount`, `unit`, the generic trigger/contact fields, `status`, `due`, `completedAt`, `skippedAt`, `contactEndsAt`, and `latestPlato`. `contactEndsAt` and `due` are backend-owned projections. Only the separately retained device/sensor route deployment and exact error envelopes remain **Needs verification**.

## UI ↔ FermentationSensorGateway WebSocket

BeerDataStore `GET fermentation/devices` and the response from `POST fermentation/devices/{deviceUid}/assignment` expose the current assignment under the wire field `assignment` (an assignment object or `null`). Brauhaus2 maps this field to the unchanged internal `FermentationDevice.activeAssignment` property.

`GET fermentation/devices` may return the optional nullable `firmwareVersion: string | null` per device. The UI displays each registered device's value on the Systeminformationen page and renders missing or null values as `–`; the stable `deviceUid` is shown as read-only secondary information. Deployment of this additive field is **Needs verification** with BeerDataStore.

On-demand temperature uses bodyless `POST fermentation/beers/{encodedBeerId}/temperature-request`. Devices advertise support in `capabilities: string[]` via `temperature_request`. The response contains `requestId`, `supported`, `status: COMPLETED`, and the persisted common measurement, whose backend representation uses numeric `id`, `beerId`, and temperatures in °C. The UI normalizes IDs and `beerId` through the common measurement mapper and rejects a missing, invalid, or wrong-beer result. BeerDataStore OpenAPI currently declares `measurement` as an optional nullable unconstrained object rather than referencing `FermentationMeasurement`; its implementation sends the canonical measurement. Deployment and contract correction are **Needs verification**.

The fermentation measurement UI keeps `deviceUid` as the internal identity for status lookup, assignment, unassignment, and alias updates, but does not display it as user-facing sensor information. The sensor-owned `deviceName` remains read-only. The optional nullable `displayName` is changed only through `PATCH fermentation/devices/{encodedDeviceUid}` with `{displayName}`, and the UI reloads canonical BeerDataStore data after success. It must never call `POST fermentation/devices/register` to rename a device. Deployment of the PATCH route, response, and exact error contract is **Needs verification** with BeerDataStore.

The browser opens a native RFC WebSocket (not Socket.IO) at same-origin `/api/fermentation/ui`, using `ws://` for an HTTP page and `wss://` for an HTTPS page. Caddy owns production routing. The initial `FERMENTATION_GATEWAY_SNAPSHOT` carries `sensors[]`; `FERMENTATION_SENSOR_STATUS_CHANGED` carries one `sensor`. A sensor is keyed by `deviceUid`, has optional `deviceName` and `beerId`, an ISO-8601 `updatedAt`, and one of `REGISTERED | ASSIGNED | UNASSIGNED | DISCONNECTED | BACKEND_UNAVAILABLE | BACKEND_ERROR`. `FERMENTATION_DATA_CHANGED` carries a non-empty `beerId` plus `change: MEASUREMENT | BUBBLE_ACTIVITY | STATE | RECIPE_ACTIONS`; it is an invalidation signal only, and the UI reloads canonical BeerDataStore REST data rather than adopting data from the socket. Unknown messages are ignored. For a sensor status carrying `beerId`, the UI uses that explicit ID to target a refresh and does not infer another assignment.

This additive live-status contract does not change BeerDataStore REST DTOs or controller Socket.IO. Caddy routing and deployed gateway support are **Needs verification** outside this repository.

The snapshot and applicable measurement, activity and invalidation events may
include `recovery: {generation, revisions: {measurements, activity, state, actions}}`.
The generation changes with the gateway process, and each revision counts the
corresponding published gateway events. These values scope reconnect recovery.
They are transient and independent from the persisted REST history cursors.
Older gateways may omit the field. The initial snapshot remains the subscription
barrier. See [Fermentation detail data loading](fermentation-data-loading.md)
for the first-load and reconnect rules.


Older gateways may carry a canonical activity row in `FERMENTATION_DATA_CHANGED` with `change: BUBBLE_ACTIVITY`. The UI handles that payload as a live `FERMENTATION_BUBBLE_ACTIVITY_RECORDED`; without a row, the event invalidates the activity range. Measurement events can supply the brew ID in the outer envelope. IDs included inside the measurement must agree with the envelope.

## Incremental fermentation measurement contract

`GET fermentation/beers/{finishedBeerId}/measurements?afterTimestamp={createdAt}&afterId={id}` requires the complete exclusive persistence cursor, ordered by `(createdAt,id)`, not `measuredAt`. Preserve the exact canonical timestamp, including submillisecond precision. The canonical DTO additively exposes nullable `startsNewSegment`. The gateway publishes `FERMENTATION_MEASUREMENT_CREATED {beerId,measurement}` and `FERMENTATION_BUBBLE_ACTIVITY_RECORDED {beerId,activity}` after commit, including identical replays. The UI also accepts the older `FERMENTATION_MEASUREMENT_RECORDED` name. Deduplication is by measurement ID and bubble `(deviceId,sequence)`; only REST responses advance either recovery cursor. UI snapshot receipt is the subscription barrier for recovery. Missing/invalid cursors are not silent failures: the UI retries a complete read once and exposes a fallback/error with retry.

`FERMENTATION_DATA_CHANGED/BUBBLE_ACTIVITY` from older gateways triggers a coalesced selected-range read; `MEASUREMENT` triggers temperature recovery. `STATE` covers phase/target/plan/journal changes and invalidates loaded guidance, brew list and devices. `RECIPE_ACTIONS` remains scoped to recipe actions. `FERMENTATION_SENSOR_CAPABILITIES_CHANGED {deviceUid,capabilities,updatedAt}` refreshes capabilities without changing assignment truth. Coordinated deployment order is backend/gateway (including migration), then UI, then firmware. Physical hardware and deployed mixed-version behavior remain **Needs verification**.

The UI no longer calls `/sensor-measurements`. Temperature, ambient temperature, and Plato come exclusively from `/measurements`; pressure and bubble windows come from `/bubble-activity`.

WaterStatus additionally supports fillId/mode/state/reason/error; see [water-filling-lifecycle.md](water-filling-lifecycle.md). The original three fields and both controller GET aliases remain valid.


## Optimized process and water realtime contract

The versioned process migration is implemented and optimized. The binding current
contract, additive REST headers, independent stream revisions, time anchors,
event-driven telemetry, water snapshots/fallback, retained local stop policy,
15-second/active-water heartbeats and monotonic process clock are documented in
[Realtime communication optimization](realtime-optimization.md).

Earlier polling-only descriptions are historical. Existing methods, command paths,
confirmation preconditions, units, temperature rounding and water cutoff remain
unchanged. No database or fermentation-gateway contract changed.


## Cumulative production temperature timeline

See [Consistent production temperature timeline](temperature-timeline.md) for the
coordinated additive clock, physical acquisition history, cursor replay, local
persistence, recovery identity and versioned archive contract. Existing local
`elapsedTime` fields retain their meaning. No deployment or product database
migration is performed. Target-Pi rendering, disk latency and real sensor behavior
remain **Needs verification**.

## System service links

`ServiceSettingsRepository` uses existing DatabaseURL and `GET/PUT config/services`
(BeerDataStore root `/config/services`). Fixed keys: `fermentationSensor`,
`victoriaLogs`, `postgresql`; each `{webUiUrl: string | null}`. PUT sends all three;
empty inputs become null. Backend-confirmed values replace the draft, errors retain
input. No localStorage. See `../SYSTEM_SERVICES.md`.

## PDF-Downloads

`GET reports/shopping-list/{beer_id}/pdf` übergibt optional `volume` in Litern und `efficiency` in Prozent als Paar. `GET reports/finished-brews/pdf` akzeptiert das optionale Startjahr `year` und den Aktivfilter `active=all|active|inactive`. Beide Routen liegen unter `DatabaseURL` und liefern Attachments als `application/pdf`. [Migration und Messwerte](server-pdf-migration.md)

### Aktueller Vorwarnzustand von Gärungsaktionen

`GET fermentation/beers/{finishedBeerId}/recipe-actions` liefert
`warningActive: boolean` pro Runtime-Aktion. Für ältere Backends darf das Feld
fehlen. Der Gateway invalidiert diese Liste per `FERMENTATION_DATA_CHANGED` mit
`beerId` und `change: "RECIPE_ACTIONS"`, wenn sich die Warnmenge ändert.
REST bleibt maßgeblich. Siehe [Vorwarnzustand](fermentation-data-loading.md#vorwarnzustand-von-gärungsaktionen).

### Finished-brew alcohol estimate

Existing `PUT finishedbeer` and `GET finishedbeers` carry the measured `originalwort` and the selected `residual_extract` in °P. Brauhaus2 optionally stores `fermentationResult` inside the existing opaque `brewValues` string when closing a brew with a usable JSON archive and valid inputs. It contains numeric `originalWort`, `residualExtract`, and `alcoholByVolume`, plus `measurementId` and `measuredAt`. BeerDataStore persists those values via its existing fields. The recipe's `alcohol` remains independent.
