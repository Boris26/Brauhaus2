# Fermentation detail data loading

## Root cause found in Brauhaus2

There is no interval or timer in the fermentation detail component. Its mount effect requests the aggregate once, and measurement mode requests the default bubble range once. The repeated traffic came from WebSocket invalidations: every `FERMENTATION_DATA_CHANGED/MEASUREMENT` and selected gateway status transition dispatched `Fermentation.LOAD`. That aggregate read fanned out into `recipe-actions`, `measurements`, `devices`, and `sensor-measurements`. A bubble invalidation similarly re-read the complete selected bubble range. Manual measurement creation also reloaded the aggregate.

`/measurements` is the canonical BeerDataStore history for beer/inside temperature, ambient/outside temperature, Plato, provenance (`MANUAL | SENSOR`), sensor/source IDs, timestamp and note. The UI chart and current values use it. The old `/sensor-measurements` consumer used only its timestamp for a “sensor last seen” label even though its DTO also contained duplicate beer and ambient temperatures plus bubble fields. Bubble count, window duration, and differential pressure are already consumed through the dedicated `/bubble-activity` API. The BeerDataStore repository/collection implementation is outside this repository, so the concrete database collection and service classes are **Needs verification** there; the cross-repository contract requires normal temperature persistence to be `FermentationMeasurements`, not a parallel sensor history.

## Implemented request lifecycle

- Page open: one parallel read each for `recipe-actions`, canonical `measurements`, and `devices`; measurement mode additionally reads the selected `/bubble-activity` range once.
- Live operation: persisted `FERMENTATION_MEASUREMENT_CREATED` (also accepted as `FERMENTATION_MEASUREMENT_RECORDED`) and `FERMENTATION_BUBBLE_ACTIVITY_RECORDED` payloads append to Redux. IDs (or device ID plus sequence for bubble windows) deduplicate repeated messages.
- Manual measurement creation: the canonical POST response is appended without a follow-up aggregate GET.
- Requested sensor measurement: Redux holds the pending/error state for the brew. The dashboard keeps the chart mounted. The persisted result and the live broadcast merge through the same ID deduplication.
- Reconnect: each loaded beer with a canonical cursor requests `GET .../measurements?afterTimestamp=<createdAt>&afterId=<id>` once and merges the suffix. A loaded beer with empty history reads its measurement endpoint once.
- Assignment, unassignment, alias changes, action skip, and explicit lifecycle changes retain their command-specific canonical reload behavior because they are infrequent user commands, not telemetry.

## Cross-repository requirements

BeerDataStore returns canonical `FermentationMeasurement` DTOs with `createdAt` and the row ID.
Gateway notifications and successful request results follow the database commit. See
[Cross-repo contracts](compatibility/cross-repo-contracts.md) for the UI WebSocket command and result.
