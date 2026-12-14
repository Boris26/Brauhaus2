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

Both diagrams have independent header ranges, each defaulting to 6 h. Only activity-range changes request activity history; temperature-range changes filter the canonical cached measurement history. Both use the same 30-second display clock and common earliest timestamp for “Alles”, with identical domain/ticks for identical ranges. Relative ranges end at browser now. No history polling was added.

Temperature continuity uses explicit segment markers only: historical firmware sent change-driven values, so elapsed time alone cannot prove a pause. Activity keeps active-window gap detection and isolation on both sides of marked aggregates. Solid colored lines show consecutive values in a segment; gray dashed rendering-only bridges join existing endpoints across segment boundaries or missing values. Bridges are excluded from measurement tooltips/legends and have descriptions distinguishing marked interruptions from unknown/missing history. No synthetic numeric measurements are inserted. Isolated observations remain visible, regular dots appear on hover. Temperature has a minimum 2 °C span plus padding; Plato stays independent.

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
