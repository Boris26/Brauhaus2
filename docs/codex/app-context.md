# Codex app context

## Repository role

This repository is a Create React App TypeScript UI named `test1`. It presents beer recipes, ingredient/database maintenance, finished brews, brewing calculations, settings, and production/control screens for a Brauhaus brewing setup. The UI uses same-origin relative paths: `/api/database` for the database/backend service, `/api/controller` for brewing control, `/api/audio` for sound tests, and `/api/fermentation/ui` for the fermentation gateway. `npm start` proxies only `/api/database` to BeerDataStore at `http://127.0.0.1:5000`, stripping the prefix to match its root-mounted routes; controller, audio, system, fermentation-gateway, and Socket.IO routes are rejected. `npm run start:prod` explicitly enables the production API and WebSocket proxy with TLS verification.

## Entry points and shell

- `src/index.tsx` eagerly imports the global color tokens, Bootstrap base CSS, SimpleBar base CSS, and `index.css` reset and fixed palette defaults before it creates the React tree. It wraps `App` in the Redux `Provider` and registers `public/service-worker.js` through `process.env.PUBLIC_URL`. Route components and their page-specific CSS remain lazy-loaded.
- `src/store.ts` dispatches `APPLICATION_START` exactly once after the root epic middleware is running. The application startup epic starts controller HTTP discovery and independently connects the fermentation gateway. The first positive availability result creates the Controller Socket.IO manager, which owns transport reconnects independently of REST results. Local database-only development disables both remote starts through the start wrapper.
- `src/containers/App.tsx` switches between a mobile-only UI and the desktop UI based on `window.innerWidth < 768`. There is no React Router in the code inspected; navigation is Redux view-state driven, with lightweight browser path synchronization in `src/utils/viewRoutes.ts` for direct links such as `/dashboard`.
- `App` owns the global `HEATER_STUCK_ON` safety dialog above both desktop and mobile content. It opens from the app-lifetime `alarm-state-changed` snapshot. Because the controller alarm is latched, an already received active alarm stays visible through a temporary Socket.IO disconnect until a later controller snapshot explicitly clears it; current temperature/heater details are shown only while the realtime connection is live. Reset uses only `POST /api/controller/Safety/Heater/Reset`. The dialog is non-dismissible and does not disappear merely because that HTTP request succeeded. Production suppresses its legacy local safety modal while rendered below this app-shell owner. Regular `EQUIPMENT_ALARM` handling remains local to Production.
- Desktop shell renders the global safety layer plus `Header` and `containers/index.tsx`. Mobile shell renders the same global safety layer plus `MobileProductionView` directly.
- Desktop and mobile views own their loading and render-error feedback through `LazyView`. A view retry preserves the Redux store and the global dialogs. See [view loading and bundle measurements](view-loading-and-bundles.md) for the failure analysis and deployment compatibility.

## Navigation/routing model

The app maps URL paths to the existing Redux views without a routing library. Navigation is an enum in `src/enums/eViews.ts` and the active view is stored at `applicationReducer.view`:

- `DASHBOARD`: compact overview for recipes, finished brews, ingredient usage, history, and current production status.
- `MAIN`: recipe table and details.
- `PRODUCTION`: active brewing controls and status.
- `DATABASE`: beer recipe form.
- `FINISHED_BREWS`: finished-brew table.
- `MEASUREMENT_DATA`: deep-linked fermentation history for one finished brew at `/finished-brews/{finishedBeerId}/measurements`; direct entry first restores the existing finished-brew list and the shared fermentation detail component owns the aggregate load.
- `BREWING_CALCULATIONS`: calculators.
- `INGREDIENTS`: ingredient maintenance.
- `SETTINGS`: application and controller settings.

The header icon bar dispatches `ApplicationActions.setViewState(...)` to select views. The Settings view also resolves subsection paths and follows browser history using the same view-state model. See [Settings layout, routes and verification](settings-layout.md).

## React architecture

The repository is mostly class-component React with Redux `connect(...)`. Function components are present for the top-level `App` and some controls. Major areas:

- `src/containers/MainView/`: recipe list/details, finished brews, header/status.
- `src/containers/Production/`: brewing production screen, process list, timeline.
- `src/containers/DatabaseOverview/`: recipe and ingredient forms.
- `src/containers/Mobile/`: mobile status, active finished brew, calculations.
- `src/components/`: reusable controls, modal, gauge, flame, water visual.
- The desktop header's explicitly confirmed shutdown action uses `SystemRepository` to send one `POST /api/system/shutdown`. It blocks duplicate requests and leaves the UI in a terminal state after HTTP success.
- `src/utils/`: calculations, recipe mapping, status normalization/selectors, file downloads, and data collection.

## State management

Redux store setup is in `src/store.ts` using `@reduxjs/toolkit` `configureStore`, `redux-thunk`, and `redux-observable` epic middleware. `rootReducer` combines these slices:

- `applicationReducer`: current view, error dialog fields, user messages, and debug state.
- `beerDataReducer`: recipes, selected recipe, recipe selected for brewing, finished brews, imported beer, form state, scaling.
- `productionReducer`: temperature, agitator and water state, normalized brewing status, backend availability, polling flag, overheat flag.
- `hopsReducer`, `maltsReducer`, `yeastReducer`, `additionalIngredientsReducer`: ingredient lists and submit/fetch flags.

Redux Observable epics drive async API calls and polling. Thunk middleware is configured but the inspected async flows are primarily epics.

## RxJS / epics

Epics exist for beer, production, hops, malts, yeast, and additional ingredients. Production epics include:

- A legacy one-shot temperature read remains available through `GET_TEMPERATURES`, but Production no longer dispatches it on mount; current temperature and sensor health/ID come from the app-lifetime Socket.IO sensor snapshot.
- Production loads persistent agitator defaults and current detail status once; current runtime configuration wins, while production edits use only the runtime config endpoint.
- Automatic water filling command plus a 1 second water-status polling stream while filling.
- Send brewing recipe and start brewing (including the optional connected default-namespace Socket.IO ID as `X-Socket-ID`), immediately store the canonical status returned by the successful start response, then emit `START_POLLING`. Confirm and next-step responses use the same existing `SET_BREWING_STATUS` Redux path. The single polling epic continues to read brewing status immediately and then every 10000 ms until process state is `FINISHED`, `ABORTED`, or `ERROR`; Production view mount/unmount does not own that lifecycle. Timed-step displays use a local wall-clock projection between responses and resynchronize to every controller status without deriving process transitions locally.
- Controller HTTP discovery uses `GET /Available/`. It retries every 20 seconds while still unreachable and permitted, and can recheck on connection loss or browser online.
- `POST /next` workflow step advancement.
- Socket.io connection for `overheat` events. Needs verification: the epic currently tries `JSON.parse(event.data)`, but `WebSocketController` passes an object `{ event, data }`, not a browser `MessageEvent`.

## API clients

Database CRUD uses `BaseRepository`, an axios instance with `baseURL: DatabaseURL`. Production/control calls use direct axios calls in `ProductionRepository` and URL constants from `src/global.ts`.

See `interfaces.md` and `docs/frontend-api-usage.md` for endpoint details.

## Error handling

- `BaseRepository` logs failed GET/POST/DELETE/POST-file requests and rethrows.
- Most production/control methods catch errors, log `Fehler beim API-Aufruf`, and return a safe fallback (`false`, `0`, or unavailable status).
- Epics often convert errors to `{ type: 'NO_OP' }`, failure actions, or backend-unavailable state.
- UI production start validates recipe-to-control mapping and shows a modal if required temperatures/times are invalid.

## LocalStorage and browser APIs

- The fixed gray/anthracite/orange design has no theme state or persistence. The browser-local UI role uses `brauhaus.uiMode`, accepts `desktop` and `controller`, and safely defaults to `desktop` when storage is missing, invalid, or unavailable.
- Mobile status view uses `navigator.vibrate` when status identity changes.
- Service worker registration occurs on window `load`.

## Build, deployment, and tests

Scripts from `package.json`:

- `npm start`: version wrapper around the CRA dev server in local-database-only proxy mode.
- `npm run start:prod`: explicitly selects the production API and WebSocket proxy mode.
- `npm run build`: production build.
- `npm test`: CRA/Jest test runner.
- `npm run build-deploy`: build and publish through the verified atomic release deployment.
- `npm run deploy`: publish an existing build or perform a rollback.
- `npm run test:deployment`: run the Python deployment safety tests independently of frontend Jest tests.


## Application version

The desktop UI has a `Version` view in the header information area. The page displays the frontend build version from `REACT_APP_VERSION`, injected before `react-scripts` runs. `scripts/resolve-app-version.js` prefers explicit CI variables (`BRAUHAUS_APP_VERSION`, `REACT_APP_VERSION`, `APP_VERSION`, `BUILD_BUILDNUMBER`, or an Azure `refs/tags/*` source branch), then `git describe --tags --always --dirty`, and finally `unknown` when Git metadata is unavailable.

## Finished-brew lifecycle and fermentation actions

Production completion creates `WAITING_FOR_FERMENTATION`; the dedicated BeerDataStore start command adopts its canonical `FERMENTATION` response and server-owned `fermentationStartedAt`. The measurement dashboard offers manual changes between `FERMENTATION`, `DIACETYL_REST`, `COLD_CRASH`, and `MATURATION` in either direction, and a confirmed transition to terminal `FINISHED`. Dry hop and additions remain separate recipe actions. `finished-brews` shows status read-only for existing rows; only manual historic creation exposes an administrative status.

The measurement dashboard adopts the canonical Plato or temperature measurement returned by BeerDataStore without reloading history. The dialog displays save failures independently from history errors. The local development proxy rewrites Host to `127.0.0.1:5000` and forwards the browser Origin. The BeerDataStore development launcher allows `http://localhost:3000` by default. Keep other local origins explicit in `BEER_DATABASE_CORS_ORIGINS` on BeerDataStore. Recipe action completion adopts the canonical action returned by BeerDataStore immediately without waiting for polling or another read. Due/pending/completed actions and contact-time status are in-app notifications. Existing PI/control Web Push remains unchanged; delivery of fermentation action/contact-time push events is **Needs verification** in BeerDataStore and the deployment push owner.

Manual fermentation values are entered through one reusable dialog shared by the measurement dashboard and the finished-brew table quick action. Every opening initializes a fresh local date/time value. The UI allows entry in `FERMENTATION`, `DIACETYL_REST`, and `COLD_CRASH`, checking again on submit; `MATURATION` and `FINISHED` remain unavailable. Sensor assignment is not required.

Clicking a finished-brew table row or activating it with Enter or Space opens `/finished-brews/{encodedFinishedBeerId}/measurements` directly. Delete and manual measurement remain independent row actions. “Zur Übersicht” returns to the table with the year and activity filters retained in Redux for the current app session. This measurement page is the single finished-brew dashboard; no separate table-overlay detail view is maintained. The measurement page emphasizes current readings, the combined temperature/Plato chart, one compact latest measurement, and the BeerDataStore-provided fermentation plan. Raw history is collapsed by default. Only completed recipe actions with a concrete `completedAt` are marked on the chart; pending triggers are not projected onto the timeline.

Production sends `FinishedBrew.fermentationStartedAt: null` when the completed brewing workflow creates the waiting record. The same request contains concrete, already scaled `fermentationActions`, and retries reuse the same payload. Detail displays never substitute `startDate`; records without the canonical timestamp show no inferred fermentation day.

## Individual fermentation guidance and journal (#94)

The existing finished-brew measurement dashboard owns recipe guidance, the batch-specific plan, actual phase runs, and the fermentation journal; there is no second route. `fermentationReducer.guidanceByBrewId` keys all four resources by concrete `FinishedBrew.id` and keeps their loading/error states separate. Missing new endpoints on an older backend stay explicit errors and never become successfully loaded empty histories. Writes are serialized by brew/entity, use canonical backend responses, and refresh only phase history after lifecycle changes.

The horizontal phase rail is a memoized projection of recipe, plan, history, and current lifecycle state. Live measurement changes do not change those references and therefore do not recalculate the rail or remount either existing chart. The rail opens phase details. The detail dialog can start an eligible phase using the same lifecycle flow as the phase dropdown. Plan editing replaces the complete plan array, whereas a lifecycle transition sends optional `phaseParameters` only for the concrete run. The two operations remain visibly separate for spontaneous phases.

Recipe editing extends `fermentationMaturation` with optional Diacetyl-rest and Cold-Crash temperature/duration fields. Absent phases remain absent. Explicit phase removal sends the backend-defined nullable temperature marker and never changes the original recipe from a finished-brew plan dialog.

## Coordinated water lifecycle corrections

See [Water filling lifecycle](water-filling-lifecycle.md). Brauhaus2 consumes additive controller
state/reason/error/fillId/mode fields, sends optional mode metadata, and confirms
explicit OFF through FillWaterStop and WaterStatus. STARTING is pending, partial
closure is not recipe completion, and zero required Nachguss allows Hauptguss.
Existing endpoints, liter units and acknowledgement bodies remain compatible.
Deployment and real-hardware calibration remain **Needs verification**.

Production's water and temperature cards share the existing `Gauge` component,
now rendered as a memoized responsive SVG. Water displays the current fill's
`WaterStatus.filledLiters` and `targetLiters`, independently of the left tank's
recipe accumulation. The existing one-second water poll and realtime temperature
sensor updates remain the sole measurement sources. See
[Water filling lifecycle](water-filling-lifecycle.md#production-measurement-cards)
for the display semantics and the constant-zero investigation.

The temperature card enables the SVG target bands and uses the shared
`getTargetTemperature` selector for both its dial and target label. Yellow ends
at target − 1 °C, green spans target ± 1 °C, and red begins at target + 1 °C.
Stale status suppresses the card's target and bands. The water arc represents
measured liters, so a zero-liter measurement draws no filled arc.

Fermentation charts now anchor their independent windows at each loaded stream's
latest measurement, with the canonical fermentation start as the lower bound.
The status timer updates age/day labels without invalidating the memoized plots.
Time gaps and absent values in another series do not imply an interruption;
manual Plato is independent of sensor temperature markers. Details and regression
coverage are in [fermentation data loading](fermentation-data-loading.md).
