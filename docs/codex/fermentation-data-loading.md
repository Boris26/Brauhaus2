# Fermentation detail data loading

## Current coordinated contract (2026-12-14)

The verified starting point was Brauhaus2 `ba47db6da32a50fcb4265f4c820e5e8413d47aca` and PostgreSQL-based BeerDataStore `7d597197d6c2cd76e2763edf012e99ec588c2571`. The analysis proved that activity invalidations were being ignored although the current gateway still emitted them, temperature recovery sent an incomplete cursor, and delayed REST snapshots could erase live records. The coordinated implementation fixes these current contracts rather than assuming an unverified event producer.

`/measurements` is canonical `FermentationMeasurements` history for beer/ambient temperatures, Plato, provenance, source IDs, `measuredAt`, `createdAt`, and note. Temperature acquisition order and persistence order are distinct. `/bubble-activity` is the separate PostgreSQL activity-window history; it carries count, active-window seconds, calibrated pressure mean, acquisition end time and additive persistence ID. The UI does not load `/sensor-measurements`. A 30-second display clock updates the shared now-based chart domain, without triggering history polling.

## Implemented request lifecycle

- Page open: one parallel read each for `recipe-actions`, canonical `measurements`, and `devices`; measurement mode additionally reads the selected `/bubble-activity` range once.
- Live operation: canonical `FERMENTATION_MEASUREMENT_CREATED` (older RECORDED alias also accepted) and `FERMENTATION_BUBBLE_ACTIVITY_RECORDED` payloads merge into Redux. IDs, or device/sequence for activity, deduplicate replays. Values arriving during the initial aggregate read are buffered; subsequent REST snapshots never remove already confirmed live measurements.
- Manual measurement creation: the canonical POST response is appended without a follow-up aggregate GET.
- Reconnect: wait for `FERMENTATION_GATEWAY_SNAPSHOT`, which confirms server-side subscription. Each known brew, including empty or currently loading histories, synchronizes. Pending aggregate loads finish first. Temperature reads use `GET .../measurements?afterTimestamp=<createdAt>&afterId=<id>` from the last successful REST response; live IDs never advance that watermark. Empty/legacy histories have an initial-read fallback. Rejected cursors trigger one visible complete-read fallback; other errors remain visible with retry controls even without cached rows.
- Activity reconnect: use the last REST-confirmed activity `id` for the same selected range. Read with inclusive `from` and optional exclusive `afterId`, **without upper `to`**; otherwise future-dated lower IDs can be skipped. Display domain filters future data. Range changes and missing/unsupported cursors read the selected range. Duplicate legacy invalidations are coalesced into one running request plus at most one trailing request; errors retain cached points.
- Legacy `MEASUREMENT` and `BUBBLE_ACTIVITY` invalidations are supported targeted-recovery signals, not safely ignorable messages. No new periodic history poll is introduced.
- Assignment, unassignment, alias changes, and explicit lifecycle changes retain their command-specific canonical reload behavior because they are infrequent user commands, not telemetry.

- Action completion and skip apply the canonical response to the selected action. When skip returns an acknowledgement without the action, the UI reads only that brew’s recipe actions to find the canonical skipped record.
- External STATE also covers plan, target and journal changes; reload the loaded guidance, brew list and devices. Local writes are protected by per-resource confirmation revisions; journal/target responses upsert rather than duplicate data already seen through a read. Capability events/current snapshots update available sensor functions; device reads wait for initial aggregate completion.
- The action rail uses the batch snapshot’s definition order for matching action IDs. Runtime rows absent from the snapshot retain the order returned by BeerDataStore. Runtime `due` and action status only affect presentation and permitted commands. Per-action advance warning in the runtime response is **Needs verification**. The notification setting alone is a duration.

## Cross-repository requirements

Temperature cursor ordering is `(createdAt,id)`, both query components mandatory. Preserve exact timestamp precision and decimal IDs. Activity GET and WS use the same canonical object, with additive `id`, `createdAt`, nullable `startsNewSegment`. Gateway publishes after commit, independently of sensor ACK, and registers the UI subscription before queueing its snapshot. The current sender/receiver contracts were checked independently and exercised by the coordinated integration tests; deployment on the target system remains **Needs verification**.

Deploy backend/gateway with additive migrations first, UI second, firmware last. Mixed versions retain canonical temperature events, legacy invalidation fallback, and selected-range recovery when activity IDs are absent. An unsupported optional cursor cannot silently disable recovery. Never rewrite historical windows or infer a precise historical pause from missing metadata.

Both diagrams use one selection and exactly the same current-time domain/ticks, margins and axis widths. Pressure shows the persisted window mean without additional averaging/deadband; the UI explains this explicitly. `startsNewSegment` breaks temperature lines and isolates an activity aggregate that may span active observations on both sides of a pause. Active duration is labelled. Rendering-only gap/axis rows contain no numeric measurement values; they preserve constant line count and linear history processing. Historical unmarked gaps remain heuristic.

## Verification

Targeted UI tests cover canonical sender payload parsing, initial/reconnect races, empty histories, legacy fallback/coalescing, cursor precision, failed recovery/retry, guidance/capability updates, shared axes and segment isolation. Independent QA passes real gateway payloads through UI epics and Axios to Flask/PostgreSQL. Lead additionally checks actual Recharts SVG axes and paths with populated or empty opposite series. Hardware sensor changes, physical pressure/temperature acquisition and deployed browser clock skew require target-system validation.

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
betroffenen geladenen Suds nach. Beim Wiederverbinden werden die Listen der
bereits geladenen Sude einmalig aktualisiert. Eine Invalidierung während des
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
