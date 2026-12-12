# Fermentation detail data loading

## Root cause found in Brauhaus2

There is no interval or timer in the fermentation detail component. Its mount effect requests the aggregate once, and measurement mode requests the default bubble range once. The repeated traffic came from WebSocket invalidations: every `FERMENTATION_DATA_CHANGED/MEASUREMENT` and selected gateway status transition dispatched `Fermentation.LOAD`. That aggregate read fanned out into `recipe-actions`, `measurements`, `devices`, and `sensor-measurements`. A bubble invalidation similarly re-read the complete selected bubble range. Manual measurement creation also reloaded the aggregate.

`/measurements` is the canonical BeerDataStore history for beer/inside temperature, ambient/outside temperature, Plato, provenance (`MANUAL | SENSOR`), sensor/source IDs, timestamp and note. The UI chart and current values use it. The old `/sensor-measurements` consumer used only its timestamp for a “sensor last seen” label even though its DTO also contained duplicate beer and ambient temperatures plus bubble fields. Bubble count, window duration, and differential pressure are already consumed through the dedicated `/bubble-activity` API. The BeerDataStore repository/collection implementation is outside this repository, so the concrete database collection and service classes are **Needs verification** there; the cross-repository contract requires normal temperature persistence to be `FermentationMeasurements`, not a parallel sensor history.

## Implemented request lifecycle

- Page open: one parallel read each for `recipe-actions`, canonical `measurements`, and `devices`; measurement mode additionally reads the selected `/bubble-activity` range once.
- Live operation: persisted `FERMENTATION_MEASUREMENT_RECORDED` and `FERMENTATION_BUBBLE_ACTIVITY_RECORDED` WebSocket payloads append to Redux. IDs (or device ID plus sequence for bubble windows) deduplicate repeated messages. Legacy invalidations no longer trigger history reads.
- Manual measurement creation: the canonical POST response is appended without a follow-up aggregate GET.
- Reconnect: each loaded beer with a last measurement requests only `GET .../measurements?afterId=<last-id>` and merges the returned suffix. Reconnect does not start polling.
- Assignment, unassignment, alias changes, and explicit lifecycle changes retain their command-specific canonical reload behavior because they are infrequent user commands, not telemetry.

- Action completion and skip apply the canonical response to the selected action. When skip returns an acknowledgement without the action, the UI reads only that brew’s recipe actions to find the canonical skipped record.
- The action rail uses the batch snapshot’s definition order for matching action IDs. Runtime rows absent from the snapshot retain the order returned by BeerDataStore. Runtime `due` and action status only affect presentation and permitted commands. Per-action advance warning in the runtime response is **Needs verification**. The notification setting alone is a duration.

## Cross-repository requirements

BeerDataStore must support ordered, exclusive `afterId` reads and return canonical `FermentationMeasurement` DTOs. The gateway path must publish the two persisted-record events only after BeerDataStore persistence succeeds. Event delivery and the endpoint deployment are **Needs verification** in BeerDataStore/FermentationSensorGateway. During a mixed-version rollout, old invalidations are safely ignored, but live points appear only after the new event contract is deployed; reconnect recovery likewise requires `afterId` support.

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
