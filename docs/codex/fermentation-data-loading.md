# Fermentation detail data loading

BeerDataStore owns the persistent measurement history. The UI reads beer and ambient
temperature and Plato from the canonical `/measurements` route. Bubble counts and the
window pressure average come from `/bubble-activity`. The latter measures Pa relative
to the sensor's calibrated baseline. It does not expose the instantaneous inlet
difference carried as an optional `pressurePa` sensor diagnostic.

## Requests and live updates

- Page open reads recipe actions, measurements, and devices in parallel for a beer
  without an aggregate cache. The view requests the selected bubble history once.
- After persistence, the gateway sends `FERMENTATION_MEASUREMENT_CREATED` with
  `beerId` and the canonical `measurement`. For bubble windows it sends
  `FERMENTATION_DATA_CHANGED` with `beerId`, `change: BUBBLE_ACTIVITY` and `activity`.
  The latter has the same six fields as an item from the history endpoint.
  The UI accepts earlier `FERMENTATION_MEASUREMENT_RECORDED` and
  `FERMENTATION_BUBBLE_ACTIVITY_RECORDED` variants as well.
- At-least-once delivery is safe. Redux deduplicates temperature and Plato by row ID
  and activity by device ID plus sequence. A replay may reuse a persisted event's
  identity. Loads merge with records that arrived while their requests were running.
  The canonical manual measurement POST response follows the same merge path.
- Legacy invalidations without a record coalesce briefly by beer and event type.
  They refresh only the affected measurement history or selected bubble range.
- The gateway snapshot confirms subscription and triggers recovery for previously
  requested beers and bubble ranges. Temperature and Plato use the exclusive
  `afterTimestamp` plus `afterId` cursor from the last successful REST response.
  It uses server `createdAt` with its exact wire precision and the numeric row ID.
  Live points and historical `measuredAt` never advance this cursor. An empty or
  legacy cache without a usable cursor reads the measurement history as the baseline.
  Bubble recovery reads the selected window again. Failures are shown alongside
  retained data and can be retried.
- Assignment, unassignment, alias changes, and lifecycle commands retain their
  targeted canonical reload behavior. Completion and skip apply the canonical
  response to the selected action. When skip returns an acknowledgement without
  the action, the UI reads only that brew’s recipe actions to find the skipped record.
- The action rail uses the batch snapshot’s definition order for matching action
  IDs. Runtime rows absent from the snapshot retain the order returned by BeerDataStore.

## Chart semantics

One selection controls both charts. The rolling windows end at the current browser
time and advance even when new data stops. The display timer sends no HTTP requests.
The `Alles` selection uses the extent of both histories. Empty and sparse series use
those same axis limits. Each stored pressure average is shown at its window end
without further filtering. Missing values and elapsed gaps break the lines and no
missing readings become zeros.

Without persistent pause markers, historical gaps are deduced from observed timings.
Temperature uses a threshold of 7.5 minutes for the five-minute firmware heartbeat.
The activity chart allows a 1.5-window timing tolerance. Short pauses within those
intervals may not appear as gaps. The activity chart combines windows from all
devices with history for the selected beer. A change of device within that gap
tolerance can connect pressure averages with different calibrated baselines.
Deployed gateway/browser behavior is **Needs verification** at the installation.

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
