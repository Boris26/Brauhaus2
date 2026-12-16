# Fermentation detail data loading

## Current coordinated contract (2026-12-14)

The verified starting point was Brauhaus2 `ba47db6da32a50fcb4265f4c820e5e8413d47aca` and PostgreSQL-based BeerDataStore `7d597197d6c2cd76e2763edf012e99ec588c2571`. The analysis proved that activity invalidations were being ignored although the current gateway still emitted them, temperature recovery sent an incomplete cursor, and delayed REST snapshots could erase live records. The coordinated implementation fixes these current contracts rather than assuming an unverified event producer.

`/measurements` is canonical `FermentationMeasurements` history for beer/ambient temperatures, Plato, provenance, source IDs, `measuredAt`, `createdAt`, and note. Temperature acquisition order and persistence order are distinct. `/bubble-activity` is the separate PostgreSQL activity-window history; it carries count, active-window seconds, calibrated pressure mean, acquisition end time and additive persistence ID. The UI does not load `/sensor-measurements`. A 30-second display clock updates the shared now-based chart domain, without triggering history polling.

## Implemented request lifecycle

- Page open: one parallel read each for `recipe-actions`, canonical `measurements`, and `devices`; measurement mode additionally reads the selected `/bubble-activity` range once.
- Live operation: canonical `FERMENTATION_MEASUREMENT_CREATED` (older RECORDED alias also accepted) and `FERMENTATION_BUBBLE_ACTIVITY_RECORDED` payloads merge into Redux. IDs, or device/sequence for activity, deduplicate replays. Values arriving during the initial aggregate read are buffered; subsequent REST snapshots never remove already confirmed live measurements.
- Manual measurement creation: the canonical POST response is appended without a follow-up aggregate GET.
- Recovery starts when the gateway delivers its subscription snapshot. The first snapshot from an idle, versioned gateway does not repeat the initial loads. If a relevant change may have raced those reads, the recovery waits for the aggregate and uses the completed REST cursor. A repeated snapshot on an open connection is ignored.
- For a reconnect, the UI compares optional gateway recovery revisions and repairs the affected resources of the visible brew. Other cached brews are marked stale and recover when opened. A real disconnect also permits one targeted measurement read for the visible brew when it already has a persistence cursor, because direct manual writes and best-effort backend notifications may be invisible to the gateway. Temperature reads use both `afterTimestamp=<createdAt>` and `afterId=<id>` from the last successful REST response. A rejected cursor, a missing cursor with a possible gap, or an older gateway can require a complete fallback for the affected brew. Live records never advance the persistence cursor. Failed reads keep the cache and can retry when a new connection is established or the brew is opened again.
- Activity reconnect: use the last REST-confirmed activity `id` for the same selected range. Read with inclusive `from` and optional exclusive `afterId`, **without upper `to`**; otherwise future-dated lower IDs can be skipped. Display domain filters future data. Range changes and missing/unsupported cursors read the selected range. Duplicate legacy invalidations are coalesced into one running request plus at most one trailing request; errors retain cached points.
- Legacy `MEASUREMENT` and `BUBBLE_ACTIVITY` invalidations are supported targeted-recovery signals, not safely ignorable messages. No new periodic history poll is introduced.
- Assignment, unassignment, alias changes, and explicit lifecycle changes retain their command-specific canonical reload behavior because they are infrequent user commands, not telemetry.

- Action completion and skip apply the canonical response to the selected action. When skip returns an acknowledgement without the action, the UI reads only that brew’s recipe actions to find the canonical skipped record.
- External STATE also covers plan, target and journal changes. Refresh the loaded brew list and relevant device metadata, and reload guidance on the visible brew while reusing its immutable recipe snapshot when already loaded. Local writes are protected by per-resource confirmation revisions; journal/target responses upsert rather than duplicate data already seen through a read. Capability events/current snapshots update available sensor functions; device reads wait for initial aggregate completion.
- The action rail uses the batch snapshot’s definition order for matching action IDs. Runtime rows absent from the snapshot retain the order returned by BeerDataStore. Runtime `due` and action status only affect presentation and permitted commands. Per-action advance warning in the runtime response is **Needs verification**. The notification setting alone is a duration.

## Cross-repository requirements

Temperature cursor ordering is `(createdAt,id)`, both query components mandatory. Preserve exact timestamp precision and decimal IDs. Activity GET and WS use the same canonical object, with additive `id`, `createdAt`, nullable `startsNewSegment`. Gateway publishes after commit, independently of sensor ACK, and registers the UI subscription before queueing its snapshot. The current sender/receiver contracts were checked independently and exercised by the coordinated integration tests; deployment on the target system remains **Needs verification**.

The earlier F01–F15 rollout required additive database migrations. The communication update needs no new migration or firmware change. Older gateways omit the recovery metadata and continue to use legacy invalidations and conservative reconnect repair for the visible brew. An unsupported optional cursor cannot silently disable recovery. Never rewrite historical windows or infer a precise historical pause from missing metadata.

Both diagrams have independent header ranges, each defaulting to 6 h. Only activity-range changes request activity history; temperature-range changes filter the canonical cached measurement history. Both use the same 30-second display clock and canonical FinishedBrew.fermentationStartedAt, with identical domain/ticks for identical ranges. The range is a maximum duration: start=max(fermentationStartedAt, end−range); “Alles” starts at fermentationStartedAt. End is browser now or a valid endDate for FINISHED. When the optional batch epoch is missing/invalid, the original main-fermentation run from the already loaded complete phase history supplies the start, provided it is the earliest run and belongs to this brew. A current/repeated phase alone, another brew, loading/error histories, startDate and measurement timestamps never supply the epoch. If no start is established, a visible note explains the bounded selected-range fallback (7 days for “Alles”). Invalid/future/reversed completion dates fall back to now. Rounded ticks adapt to duration, include seconds for short histories and distinguish DST duplicate local times. No history polling was added.

Temperature continuity uses explicit segment markers only: historical firmware sent change-driven values, so elapsed time alone cannot prove a pause. Activity keeps active-window gap detection and isolation on both sides of later marked aggregates. The first valid aggregate starts a regular series even when marked (initial calibration); it does not isolate its unmarked successor. No calibration intervals are inferred from timestamps. Solid colored lines show consecutive values in a segment; gray dashed rendering-only bridges join existing endpoints across segment boundaries or missing values. Bridges are excluded from measurement tooltips/legends and have descriptions distinguishing marked interruptions from unknown/missing history. No synthetic numeric measurements are inserted. Manual-to-manual endpoints are connected linearly in the series color across separators/missing rows as well; the decision uses per-series `MANUAL | SENSOR` provenance preserved when timestamps are merged. Manual dots remain visible, including in otherwise continuous segments. Sensor gaps and mixed-source transitions retain their previous bridge logic. Isolated observations remain visible, regular sensor dots appear on hover. Temperature has a minimum 2 °C span plus padding; Plato stays independent.

Pressure offers “Geglättet” (default) and “Ungeglättet”. The former restores the previous trailing five-value mean and inclusive ±0.1 Pa deadband solely on display copies, resetting at segment boundaries and absent pressure. Canonical stored/Redux pressure stays unchanged, including zero/negative/null. Firmware parameters and contracts are unchanged. Exact action lines remain at completedAt; three horizontal label groups bound density, with full names/amounts/times in SVG title tooltips. Explanation text lives in header info tooltips.

## Verification

Targeted UI tests cover canonical sender payload parsing, initial/reconnect races, empty histories, legacy fallback/coalescing, cursor precision, failed recovery/retry, guidance/capability updates, shared axes and segment isolation. Independent QA passes real gateway payloads through UI epics and Axios to Flask/PostgreSQL. Lead additionally checks actual Recharts SVG axes and paths with populated or empty opposite series. The communication update was additionally checked with real local Gateway WebSockets and an instrumented Redux run across an outage and view switch. Structured Browser diagnostics use the existing opt-in `brewmasterDebugMetrics` setting. Hardware and the deployed proxy setup require target-system validation.

### Chart UX regression verification (2026-12-14)

Started from a clean working directory at freshly fetched `origin/master` / remote HEAD `2c19d8f9864c9b38d811ab834c415d36b32d1130`, including pipeline merge #361 (`46205c0`). No old worktree was used. Recovery epics, reducers, DTOs and repositories remain unchanged.

The 25 fermentation/detail regression suites pass (296 tests), followed by successful focused chart checks and an additional real-SVG singleton/empty-history check. Real Recharts rendering covers historical constant lines, dashed segment bridges, no permanent regular dots, dense action grouping and visible measured zero. Selection tests cover independent controls without extra requests, equal/different domains, smoothing toggles and retained mounts. `tsc --noEmit`, production build and `git diff --check` pass. Existing CSS theme tokens are used; manual browser theme review and deployed physical sensor/reconnect checks remain **Needs verification**.

## Vorwarnzustand von Gärungsaktionen

Der lokale BeerDataStore-Vertrag ab `a1faa69` definiert `warningActive` als
aktuelle serverseitige Projektion auf dem Runtime-DTO von
`GET /fermentation/beers/{finishedBeerId}/recipe-actions`. REST und Scheduler
verwenden dieselbe Zeitfensterberechnung mit der aktuellen Konfiguration
`fermentationActionWarningSeconds` in Sekunden. Ein fehlendes Feld bei älteren
Backends ergibt den bisherigen Status ohne Vorwarnung. `warnedAt` bleibt ein
Zeitstempel der Benachrichtigungshistorie.

Der vorhandene UI-WebSocket sendet `FERMENTATION_DATA_CHANGED` mit
`change: "RECIPE_ACTIONS"` und `beerId` (konkrete `FinishedBrew.id`). Bei einer
Änderung der Warnmenge lädt die UI ausschließlich die REST-Aktionsliste des
betroffenen sichtbaren Suds nach. Andere geladene Sude werden bei Bedarf
als veraltet markiert. Beim Wiederverbinden wird die Aktionsliste des sichtbaren
Suds bei geänderter oder unbekannter Gateway-Revision nachgezogen. Eine Invalidierung während des
initialen Ladens wartet auf den Abschluss des Aggregatabrufs. Die vorhandene
Messhistorie, Sensorzuordnungen und Diagramme bleiben dabei erhalten.

Pfeilleiste und geöffneter Aktionsdialog lesen dieselbe Aktionsliste. Die Anzeige
verwendet `COMPLETED` und `SKIPPED` vor `due`, dann `warningActive`, dann
„Geplant“. Die vorhandene Definitions- bzw. Anzeigereihenfolge bleibt stabil.
Bestätigen und Überspringen verwenden die bestehenden Endpunkte, Regeln und
kanonischen Antworten.

Der Gateway-Vertrag signalisiert Änderungen der Warnmenge. Bei Vorwarnzeit
null oder einer vollständig zwischen Scheduler-Ticks verstrichenen Warnphase
kann ein Fälligkeitswechsel ohne eigenes `RECIPE_ACTIONS`-Signal auftreten.
Die UI übernimmt ihn beim nächsten bestehenden REST-Abruf. Die Auslieferung von
BeerDataStore und Gateway mit diesem Vertrag ist **Needs verification**.

## Dashboard axis/action UX (2026-12-14)

UI-only correction based on freshly fetched remote master `8dd6422e44913b7bf7747dac99933d424e87494e`; no other repository, DTO, endpoint, cursor, persistence or polling changes. Activity reads use the same canonical lifecycle bounds for their lower `from` boundary, so completed brews load their final selected interval rather than the current wall-clock interval. The existing recovery cursor, absence of an upper REST cutoff, fallback and coalescing remain unchanged. The display clock remains local and does not request history. Existing pressure trailing mean/deadband is unchanged.

Visible display values define independent padded, rounded activity domains/ticks. Blubbs/min starts at zero with an upper bound of at least four. Differential pressure includes negative/zero values. Temperature retains its padded minimum span; Plato now also has an explicit padded independent domain. Recharts overflow clipping applies to lines, isolated points and rendering-only bridges; hover dots have an explicit plot clip because Recharts renders them outside the Line's clip group.

A confirmed empty runtime action list omits the entire card; all statuses remain eligible for display. Unknown/loading/error states retain explicit feedback. Live updates reuse the same runtime list and existing invalidation flow. Exact calibration intervals are unavailable in these DTOs, so no calibration shading is displayed. Historical time gaps without markers remain unknown rather than asserted pauses. Deployed hardware/calibration and manual browser review remain **Needs verification**.

Validation: `tsc --noEmit` and 25 relevant Jest suites (324 tests) pass, including actual SVG path bounds/clip references, hover clipping, both pressure modes, completed-brew REST bounds/cursor preservation, and display-clock updates without extra read dispatches. Production-build validation also uncovered an existing `import/first` error in fermentationEpics; only the import order was corrected.

## Finalization: lifecycle availability and available height

Remote master was fetched and verified at `8dd6422e44913b7bf7747dac99933d424e87494e`; previous working-tree changes were preserved. Reproduced X-axis failure: null/omitted `FinishedBrew.fermentationStartedAt` silently yielded the full selected lookback, even with an original main-fermentation start present in the already-loaded phase history. The former tests supplied the batch epoch directly and did not cover this dashboard input. Both chart props and the explicit Recharts numeric domains were already correct. The shared `fermentationStartTime` resolver now supplies the original loaded history epoch as a secondary source to the dashboard and existing activity reads; no additional fetch is dispatched on history arrival. No lifecycle state or recipe-action epoch is rewritten. The display clock uses the current instant on render as well as its existing 30-second tick, avoiding a stale pre-start clock briefly treating a newly confirmed start as future. Actual affected production payload remains **Needs verification**, since neither the local backend nor IDE browser inspection was available during diagnosis.

The measurement route is a height-constrained vertical flex container; details fills its content height, intrinsic summary/guidance/actions remain fixed content, and both chart cards use the same zero-basis flex share. Fixed 230px chart heights and size containment were removed. The activity content wrapper and both plots propagate flex sizing to ResponsiveContainer, preserving its existing ResizeObserver. Plot minimum is 11rem, card minimum 16rem; the route scrolls when the content cannot fit. Chart cards do not clip tooltips; the existing SVG clips continue to constrain measured paths. No JavaScript height calculations/listeners or requests were added. Y domains, pressure smoothing and recovery remain unchanged.

Finalization validation: 25 relevant Jest suites / 329 tests pass, including the missing-epoch/initial-history reproduction, repeated phases, unknown/future start times, a real SVG test proving that 30 minutes fills the plot at 6h selection, and actual ResponsiveContainer ResizeObserver resizing at multiple dimensions while toggling actions with unchanged read-dispatch counts. `tsc --noEmit`, production build and `git diff --check` pass. The initially blocked browser validation was completed after the user authorized a Chrome daemon retry with elevated sandbox permissions; see the measurements below.

### Browser verification after authorized daemon retry

Verified the existing production build from the clean working tree at `3c84eae000a747f07c80c2a332f942c8973b0723`, using an isolated Chrome context and a localhost-only fixture server. No production service or hardware was accessed. The fixture omitted `fermentationStartedAt` and supplied the original main-fermentation run plus 30 minutes of measurements. Both real chart domains/ticks matched and began at that original run. An eight-hour run selected at 6h produced a six-hour window; temperature “Alles” changed independently; terminal `endDate` fixed both upper bounds. The affected production brew payload remains **Needs verification**; this browser check verifies the implemented code path with representative data.

Measured CSS layout: at 1440×1080 both cards were 366.14/366.16px high, dynamically shrinking to 323.55/323.56px when an action appeared and returning to their previous sizes when it disappeared. At 1920×1440 both grew to 546.14/546.16px and filled the available space. At 1024×600 both retained 256px minimum height; the route had 818px of scroll content in a 464px viewport and scrolled to reveal the final chart. Axes and legends remained within the cards. Both hovered tooltips were visible and completely inside their cards. Screenshot inspected at `/tmp/fermentation-browser-desktop.png` (temporary verification artifact).

The nine initial database REST reads remained nine across resizing, dynamic action insertion/removal, independent temperature selection and lifecycle fixture updates. Test fixtures/actions were confined to the browser's local Redux store. No application-code change was needed during this browser verification. Existing TypeScript, 329 regression tests and production-build results remain valid.

## Manual measurement line segments

The measurement chart preserves provenance per numeric series (beer temperature, ambient temperature, Plato), rather than assigning one source to a timestamp containing multiple records. Between consecutive finite endpoints, two explicitly manual values always connect with a straight colored line, independent of elapsed time or intervening rows from other series. Existing timestamp collision/value precedence is preserved; provenance follows the selected numeric value. Unknown provenance retains the existing logic. Manual points stay visible. Sensor interruption markers and missing values still produce gray dashed bridges; mixed manual/sensor transitions keep their previous behavior.

Connections reuse only measured endpoints and are excluded from tooltips and legends. Separator rows contain no numeric readings. No measurements, REST/WS DTOs, persistence, units, IDs, polling, or backend/control contracts change. Regression coverage uses real SVG paths for 6 h, 24 h, 7 days and All, with marker, missing-value and regular segments, plus mixed sources and timestamp collisions.

## Measurement-anchored chart windows (2026-12-14 correction)

Verified remote HEAD is `master`, fetched with `git fetch --prune`, at
`dfe1d50c30a1643fa0df63c1b9d156aadf4e3ae3`; the working tree was clean and is the
current repository checkout (no older worktree was used).

This supersedes the shared display-clock domains described above. Each chart now
ends at the greatest valid timestamp in its own loaded measurement stream. Its
selected lookback starts at `max(fermentationStart, latestTimestamp - rangeMs)`;
“All” starts at the canonical epoch (including the existing original-phase
fallback). Completion time no longer extends a curve beyond the last observation.
Empty streams use a deterministic start/empty fallback, never the moving clock.
The existing 30-second refresh now serves only age/day/status displays. Memoized
window references and chart props remain stable on those ticks and unrelated
status changes. Temperature filtering is memoized as well.

Missing values in a combined temperature/Plato row were wrongly treated as
interruptions in another series. Such consecutive real endpoints now receive
solid colored connections. Manual Plato ignores temperature segment markers and
has no assumed cadence. A manual Plato-only marker cannot split temperature.
The activity chart no longer infers a pause from elapsed time versus windowSeconds.
Explicit sensor markers still split temperature; a resumed activity aggregate
remains isolated on both sides, and the initial calibration marker remains in the
first regular segment. Gray bridges require a segment boundary. No numeric
intermediate readings are created. Missing pressure remains missing.

Compatibility: UI presentation only. REST paths, query/cursor/recovery logic,
request counts, WS DTOs, IDs, units, enums and stored data are unchanged. Existing
REST range loading is retained; domains describe observations already loaded into
the respective stream. No backend, firmware, PI, smoothing algorithm, dynamic Y
axis or flex-layout changes. Deployed marker availability/physical fault labeling
remains **Needs verification**; no pause/failure distinction is invented from the
single existing startsNewSegment flag.

Validation: 25 relevant Jest suites / 336 tests pass, covering the five-minute
render-count regression with advancing age labels and no added load dispatches,
new/corrected temperature and manual Plato, independent activity/range updates,
pressure mode selection, constant/sparse histories, explicit interruption markers,
initial calibration, actual SVG connections/clips, ResizeObserver resizing, and
existing incremental/reconnect recovery. The final unknown-start/empty-stream
axis case was additionally checked in the window and dashboard suites (21 tests).
`tsc --noEmit` and production build pass; existing CRA/Babel dependency warnings
and test-environment React/zero-size warnings remain outside this correction.

## Original wort and completion

The dashboard records measured `FinishedBrew.originalwort` through the existing `PUT /finishedbeer` update while the brew is waiting or in progress. This write sends only the brew ID and measured value, so a concurrent sensor start keeps its server-owned state and timestamp. A pre-existing positive value is reused. The gateway still starts fermentation and BeerDataStore remains the owner of `fermentationStartedAt`. The Plato chart combines that measured batch field with the canonical start or the already supported original-phase fallback. The anchor takes the Plato slot at that instant and preserves other series there. It participates in the independent measurement window, including “Alles”, and uses the existing solid visual connections. Neither the anchor nor the line adds a fermentation measurement.

When transitioning to `FINISHED`, Brauhaus2 reads the full canonical measurement history and selects by `measuredAt`. Temperature-only records, implausible extract values, readings at or before a known fermentation start and readings after completion do not supply the final extract. If timestamps tie, the greater persistence ID wins. A failed history read leaves the brew open for retry. The existing update saves `residual_extract` with the terminal state. The estimate uses the existing finished-brew factor of `0.5 × (original wort − apparent extract)` in percent by volume. When both values are present, an additive `fermentationResult` field in the existing JSON `brewValues` records the inputs, the measurement ID and time, and the estimate. The rest of the brew archive and all measurement records are preserved. Legacy valid scalar values still support an estimate. For a legacy zero without archived provenance, the dashboard checks whether the latest valid measurement at completion confirms it.
