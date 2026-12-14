import {ofType} from 'redux-observable';
import {EMPTY, from, merge, Observable, of} from 'rxjs';
import {auditTime, catchError, exhaustMap, filter, groupBy, map, mergeMap, switchMap, take, takeUntil} from 'rxjs/operators';
import {FermentationActions, FermentationActionTypes} from '../actions/fermentation.actions';
import {FermentationRepository} from '../repositorys/FermentationRepository';
import {FermentationGatewayWebSocketController, FermentationGatewayMessage} from '../utils/FermentationGatewayWebSocketController';
import {RootState} from '../reducers/rootReducer';
import {BubbleActivityRange, mapBubbleActivity, mapFermentationMeasurement} from '../model/Fermentation';
import {ApplicationActions, BeerActions} from '../actions/actions';
import axios from 'axios';
import {relativeFermentationDomain} from '../utils/fermentationChartTime';

let gatewayController: FermentationGatewayWebSocketController | null = null;

const guidanceErrorMessage = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    const body = error.response?.data as {message?: unknown; detail?: unknown; error?: unknown} | undefined;
    const nestedError = body?.error && typeof body.error === 'object'
      ? body.error as {message?: unknown; code?: unknown}
      : undefined;
    const candidate = nestedError?.message ?? body?.message ?? body?.detail
      ?? (typeof body?.error === 'string' ? body.error : nestedError?.code);
    return typeof candidate === 'string' && candidate.trim() ? candidate : error.message;
  }
  return error instanceof Error ? error.message : 'Die Gärdaten konnten nicht verarbeitet werden.';
};

const guidanceResource = async <T>(request: Promise<T>) => {
  try { return {status: 'loaded' as const, data: await request}; }
  catch (error) { return {status: 'error' as const, error: guidanceErrorMessage(error)}; }
};

export const loadFermentationEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.LOAD),
  groupBy((action: any) => action.payload.brewId),
  mergeMap((group$: any) => group$.pipe(switchMap((action: any) =>
    from(FermentationRepository.getDetails(action.payload.brewId)).pipe(
      map(details => FermentationActions.loadSuccess(action.payload.brewId, details)),
      catchError(error => of(FermentationActions.loadFailure(action.payload.brewId, error.message)))
    )
  )))
);

export const refreshFermentationDevicesEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.REFRESH_DEVICES),
  switchMap(() => from(FermentationRepository.getDevices()).pipe(
    map(devices => FermentationActions.refreshDevicesSuccess(devices)),
    catchError(() => of(ApplicationActions.openErrorDialog(true, 'Sensorstatus nicht verfügbar', 'Die Sensorzuordnungen konnten nicht aktualisiert werden. Bitte lade die Ansicht erneut.')))
  )),
);

export const refreshFermentationActionsEpic = (action$: any, state$: {value: RootState}) => action$.pipe(
  ofType(FermentationActionTypes.REFRESH_ACTIONS),
  groupBy((action: any) => action.payload.brewId),
  mergeMap((group$: any) => group$.pipe(switchMap((action: any) => {
    const {brewId, background} = action.payload;
    const forBrew = filter((event: any) => event.payload.brewId === brewId);
    // An invalidation during the aggregate read must be applied after its snapshot.
    const ready$ = state$.value.fermentationReducer.loadingIds.includes(brewId)
      ? action$.pipe(ofType(FermentationActionTypes.LOAD_SUCCESS, FermentationActionTypes.LOAD_FAILURE), forBrew, take(1))
      : of(null);
    return ready$.pipe(switchMap(() => from(FermentationRepository.getActions(brewId)).pipe(
      map(actions => FermentationActions.refreshActionsSuccess(brewId, actions)),
      takeUntil(action$.pipe(ofType(FermentationActionTypes.LOAD), forBrew)),
      catchError(() => background ? EMPTY : of(ApplicationActions.openErrorDialog(true, 'Gärungsaktionen nicht verfügbar', 'Die Gärungsaktionen konnten nicht aktualisiert werden. Bitte lade die Ansicht erneut.'))),
    )));
  }))),
);

export const createMeasurementEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.CREATE_MEASUREMENT),
  groupBy((action: any) => action.payload.measurement.finishedBeerId),
  mergeMap((group$: any) => group$.pipe(exhaustMap((action: any) => {
    const brewId = action.payload.measurement.finishedBeerId;
    return from(FermentationRepository.createMeasurement(action.payload.measurement)).pipe(
      map(measurement => FermentationActions.createMeasurementSuccess(brewId, measurement)),
      catchError(error => of(FermentationActions.createMeasurementFailure(brewId, error.message)))
    );
  })))
);

const temperatureRequestError = (error: unknown): string => {
  const code: unknown = axios.isAxiosError(error) ? error.response?.data?.error : undefined;
  switch (code) {
    case 'BEER_NOT_FOUND': return 'Das Bier wurde nicht gefunden.';
    case 'BEER_NOT_ASSIGNABLE': return 'In dieser Gärphase ist keine Temperaturmessung möglich.';
    case 'DEVICE_UNASSIGNED': return 'Diesem Bier ist kein Sensor zugeordnet.';
    case 'TEMPERATURE_REQUEST_UNSUPPORTED': return 'Der Sensor unterstützt keine Temperaturmessung auf Anforderung.';
    case 'DEVICE_NOT_CONNECTED': return 'Der Sensor ist nicht verbunden.';
    case 'REQUEST_ALREADY_PENDING': return 'Eine Temperaturmessung läuft bereits.';
    case 'TEMPERATURE_REQUEST_TIMEOUT': return 'Die Temperaturmessung hat zu lange gedauert.';
    case 'TEMPERATURE_MEASUREMENT_FAILED': return 'Die Temperaturmessung am Sensor ist fehlgeschlagen.';
    default: return 'Die Temperaturmessung konnte nicht angefordert werden. Bitte erneut versuchen.';
  }
};

export const requestTemperatureEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.REQUEST_TEMPERATURE),
  groupBy((action: any) => action.payload.deviceUid),
  mergeMap((group$: any) => group$.pipe(exhaustMap((action: any) => {
    const {brewId, deviceUid} = action.payload;
    return from(FermentationRepository.requestTemperature(brewId)).pipe(
      map(measurement => FermentationActions.requestTemperatureSuccess(brewId, deviceUid, measurement)),
      catchError(error => of(FermentationActions.requestTemperatureFailure(brewId, deviceUid, temperatureRequestError(error)))),
    );
  }))),
);

export const completeFermentationActionEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.COMPLETE_ACTION),
  groupBy((action: any) => `${action.payload.brewId}/${action.payload.actionId}`),
  mergeMap((group$: any) => group$.pipe(exhaustMap((action: any) =>
    from(FermentationRepository.completeAction(action.payload.brewId, action.payload.actionId)).pipe(
      map(completedAction => FermentationActions.completeActionSuccess(action.payload.brewId, completedAction)),
      catchError(error => of(FermentationActions.completeActionFailure(action.payload.brewId, action.payload.actionId, error.message)))
    )
  )))
);

export const skipFermentationActionEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.SKIP_ACTION),
  groupBy((action: any) => `${action.payload.brewId}/${action.payload.actionId}`),
  mergeMap((group$: any) => group$.pipe(exhaustMap((action: any) =>
    from(FermentationRepository.skipAction(action.payload.brewId, action.payload.actionId)).pipe(
      map(skippedAction => FermentationActions.skipActionSuccess(action.payload.brewId, skippedAction)),
      catchError(error => of(FermentationActions.skipActionFailure(action.payload.brewId, action.payload.actionId, error.message)))
    )
  )))
);

export const assignDeviceEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.ASSIGN_DEVICE),
  groupBy((action: any) => action.payload.deviceId),
  mergeMap((group$: any) => group$.pipe(exhaustMap((action: any) =>
    from(FermentationRepository.assignDevice(action.payload.deviceId, action.payload.brewId)).pipe(
      mergeMap(() => of(FermentationActions.assignDeviceSuccess(action.payload.deviceId, action.payload.brewId), FermentationActions.load(action.payload.brewId))),
      catchError(error => of(FermentationActions.assignDeviceFailure(action.payload.deviceId, action.payload.brewId, error.message)))
    )
  )))
);

export const unassignDeviceEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.UNASSIGN_DEVICE),
  groupBy((action: any) => action.payload.deviceId),
  mergeMap((group$: any) => group$.pipe(exhaustMap((action: any) =>
    from(FermentationRepository.unassignDevice(action.payload.deviceId)).pipe(
      mergeMap(() => of(FermentationActions.unassignDeviceSuccess(action.payload.deviceId, action.payload.brewId), FermentationActions.load(action.payload.brewId))),
      catchError(error => of(FermentationActions.unassignDeviceFailure(action.payload.deviceId, action.payload.brewId, error.message)))
    )
  )))
);

export const updateDeviceDisplayNameEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.UPDATE_DEVICE_DISPLAY_NAME),
  groupBy((action: any) => action.payload.deviceUid),
  mergeMap((group$: any) => group$.pipe(exhaustMap((action: any) => {
    const {deviceUid, brewId, displayName} = action.payload;
    return from(FermentationRepository.updateDeviceDisplayName(deviceUid, displayName)).pipe(
      mergeMap(() => of(FermentationActions.updateDeviceDisplayNameSuccess(deviceUid, brewId), FermentationActions.load(brewId))),
      catchError(() => of(FermentationActions.updateDeviceDisplayNameFailure(deviceUid, brewId, 'Sensor-Alias konnte nicht gespeichert werden.')))
    );
  })))
);

export const gatewayMessageAction = (message: FermentationGatewayMessage) => {
  if (message.type === 'FERMENTATION_GATEWAY_SNAPSHOT') return FermentationActions.gatewaySnapshotReceived(message.sensors);
  if (message.type === 'FERMENTATION_SENSOR_STATUS_CHANGED') return FermentationActions.gatewaySensorStatusChanged(message.sensor);
  if (message.type === 'FERMENTATION_SENSOR_RUNTIME_CHANGED') return FermentationActions.gatewaySensorRuntimeChanged(message.deviceUid, message.measurementState, message.updatedAt);
  if (message.type === 'FERMENTATION_MEASUREMENT_CREATED' || message.type === 'FERMENTATION_MEASUREMENT_RECORDED') {
    return FermentationActions.measurementsReceived(message.beerId, [mapFermentationMeasurement({beerId: message.beerId, ...message.measurement})]);
  }
  if (message.type === 'FERMENTATION_BUBBLE_ACTIVITY_RECORDED') return FermentationActions.bubbleActivityReceived(message.beerId, mapBubbleActivity(message.activity));
  if (message.type === 'FERMENTATION_DATA_CHANGED' && message.change === 'BUBBLE_ACTIVITY' && 'activity' in message) {
    return FermentationActions.bubbleActivityReceived(message.beerId, mapBubbleActivity(message.activity));
  }
  return FermentationActions.gatewayDataChanged(message.beerId, message.change);
};

export const fermentationGatewayWebSocketEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.GATEWAY_CONNECT, FermentationActionTypes.GATEWAY_DISCONNECT),
  switchMap((action: any) => {
    if (action.type === FermentationActionTypes.GATEWAY_DISCONNECT) {
      gatewayController?.disconnect();
      gatewayController = null;
      return EMPTY;
    }
    return new Observable<any>(observer => {
      gatewayController ??= new FermentationGatewayWebSocketController(
        message => observer.next(gatewayMessageAction(message)),
        connected => observer.next(FermentationActions.gatewayConnectionChanged(connected)),
      );
      gatewayController.connect();
      return () => {
        gatewayController?.disconnect();
        gatewayController = null;
      };
    });
  }),
);

/** Connectivity messages update transient status only; domain mutations have explicit socket payloads. */
export const refreshFermentationAfterGatewayStatusEpic = (action$: any, _state$: {value: RootState}) => action$.pipe(
  ofType(FermentationActionTypes.GATEWAY_SENSOR_STATUS_CHANGED),
  mergeMap(() => EMPTY),
);

/** Translate gateway invalidations into targeted REST reloads; socket payloads never replace canonical data. */
const refreshFermentationActionsAfterGatewayDataEpic = (action$: any, state$: {value: RootState}) => action$.pipe(
  ofType(FermentationActionTypes.GATEWAY_DATA_CHANGED, FermentationActionTypes.GATEWAY_CONNECTION_CHANGED),
  filter((action: any) => !['MEASUREMENT', 'BUBBLE_ACTIVITY'].includes(action.payload.change)),
  mergeMap((action: any) => {
    const {byBrewId, loadingIds} = state$.value.fermentationReducer;
    if (action.type === FermentationActionTypes.GATEWAY_CONNECTION_CHANGED) {
      if (!action.payload.connected) return EMPTY;
      const brewIds = new Set([...Object.keys(byBrewId), ...loadingIds]);
      return of(...Array.from(brewIds, brewId => FermentationActions.refreshActions(brewId, true)));
    }
    const {beerId, change} = action.payload;
    if (change === 'STATE') return of(BeerActions.getFinishedBeers(true));
    if (change === 'RECIPE_ACTIONS' && (Object.prototype.hasOwnProperty.call(byBrewId, beerId) || loadingIds.includes(beerId))) {
      return of(FermentationActions.refreshActions(beerId, true));
    }
    return EMPTY;
  }),
);

/** Older gateways that only invalidate data still refresh the affected history. */
const refreshLegacyMeasurementHistoryEpic = (action$: any, state$: {value: RootState}) => action$.pipe(
  ofType(FermentationActionTypes.GATEWAY_DATA_CHANGED),
  filter((action: any) => action.payload.change === 'MEASUREMENT' || action.payload.change === 'BUBBLE_ACTIVITY'),
  groupBy((action: any) => JSON.stringify([action.payload.beerId, action.payload.change])),
  mergeMap((group$: any) => group$.pipe(auditTime(75), mergeMap((action: any) => {
    const {beerId, change} = action.payload;
    const state = state$.value.fermentationReducer;
    if (change === 'BUBBLE_ACTIVITY') {
      const bubble = state.bubbleActivityByBrewId[beerId];
      return bubble ? of(FermentationActions.loadBubbleActivity(beerId, bubble.selectedRange)) : EMPTY;
    }
    return state.byBrewId[beerId] || state.pendingMeasurements[beerId] ? of(FermentationActions.recoverMeasurements(beerId)) : EMPTY;
  }))),
);

export const refreshFermentationAfterGatewayDataEpic = (action$: any, state$: {value: RootState}) => merge(
  refreshFermentationActionsAfterGatewayDataEpic(action$, state$),
  refreshLegacyMeasurementHistoryEpic(action$, state$),
);

export const recoverMeasurementsAfterReconnectEpic = (action$: any, state$: {value: RootState}) => action$.pipe(
  // The snapshot confirms that the gateway has subscribed this socket to live events.
  ofType(FermentationActionTypes.GATEWAY_SNAPSHOT_RECEIVED),
  mergeMap(() => {
    const {byBrewId, bubbleActivityByBrewId, pendingMeasurements} = state$.value.fermentationReducer;
    const brewIds = Array.from(new Set([...Object.keys(byBrewId), ...Object.keys(pendingMeasurements)]));
    return from([
      ...brewIds.map(brewId => FermentationActions.recoverMeasurements(brewId)),
      ...Object.entries(bubbleActivityByBrewId).map(([brewId, bubble]) => FermentationActions.loadBubbleActivity(brewId, bubble.selectedRange)),
    ]);
  }),
);

export const recoverMeasurementsEpic = (action$: any, state$: {value: RootState}) => action$.pipe(
  ofType(FermentationActionTypes.RECOVER_MEASUREMENTS),
  groupBy((action: any) => action.payload.brewId),
  mergeMap((group$: any) => group$.pipe(switchMap((action: any) => {
    const {brewId} = action.payload;
    const cursor = state$.value.fermentationReducer.measurementCursors[brewId];
    return from(FermentationRepository.getMeasurements(brewId, cursor)).pipe(
      map(measurements => FermentationActions.recoverMeasurementsSuccess(brewId, measurements)),
      catchError(error => of(FermentationActions.recoverMeasurementsFailure(brewId, error.message))),
    );
  }))),
);

export const bubbleActivityBounds = (range: BubbleActivityRange, now = new Date()): {from?: string; to?: string} => {
  const domain = relativeFermentationDomain(range, now.getTime());
  if (!domain) return {};
  return {from: new Date(domain[0]).toISOString(), to: new Date(domain[1]).toISOString()};
};

export const loadBubbleActivityEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.LOAD_BUBBLE_ACTIVITY),
  groupBy((action: any) => action.payload.brewId),
  mergeMap((group$: any) => group$.pipe(switchMap((action: any) => {
    const {brewId, range} = action.payload;
    const bounds = bubbleActivityBounds(range);
    return from(FermentationRepository.getBubbleActivity(brewId, bounds.from, bounds.to)).pipe(
      map(activity => FermentationActions.loadBubbleActivitySuccess(brewId, range, activity)),
      catchError(error => of(FermentationActions.loadBubbleActivityFailure(brewId, range, error.message)))
    );
  })))
);

export const loadFermentationGuidanceEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.LOAD_GUIDANCE),
  groupBy((action: any) => action.payload.brewId),
  mergeMap((group$: any) => group$.pipe(switchMap((action: any) => {
    const brewId = action.payload.brewId;
    return from(Promise.all([
      guidanceResource(FermentationRepository.getRecipeGuidance(brewId)),
      guidanceResource(FermentationRepository.getPlan(brewId)),
      guidanceResource(FermentationRepository.getPhaseHistory(brewId)),
      guidanceResource(FermentationRepository.getJournal(brewId)),
    ])).pipe(map(([recipe, plan, phases, journal]) => FermentationActions.loadGuidanceResult(brewId, {recipe, plan, phases, journal})));
  })))
);

export const refreshFermentationPhasesEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.REFRESH_PHASES),
  groupBy((action: any) => action.payload.brewId),
  mergeMap((group$: any) => group$.pipe(switchMap((action: any) => from(FermentationRepository.getPhaseHistory(action.payload.brewId)).pipe(
    map(phases => FermentationActions.refreshPhasesSuccess(action.payload.brewId, phases)),
    catchError(error => of(FermentationActions.refreshPhasesFailure(action.payload.brewId, guidanceErrorMessage(error)))),
  ))))
);

export const saveFermentationPlanEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.SAVE_PLAN),
  groupBy((action: any) => action.payload.brewId),
  mergeMap((group$: any) => group$.pipe(exhaustMap((action: any) => from(FermentationRepository.replacePlan(action.payload.brewId, action.payload.plan)).pipe(
    map(plan => FermentationActions.savePlanSuccess(action.payload.brewId, plan)),
    catchError(error => of(FermentationActions.savePlanFailure(action.payload.brewId, guidanceErrorMessage(error)))),
  ))))
);

export const addFermentationTemperatureChangeEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.ADD_TEMPERATURE_CHANGE),
  groupBy((action: any) => `${action.payload.brewId}/${action.payload.phaseId}`),
  mergeMap((group$: any) => group$.pipe(exhaustMap((action: any) => from(FermentationRepository.addTemperatureChange(action.payload.brewId, action.payload.phaseId, action.payload.targetTemperature)).pipe(
    map(change => FermentationActions.addTemperatureChangeSuccess(action.payload.brewId, action.payload.phaseId, change)),
    catchError(error => of(FermentationActions.addTemperatureChangeFailure(action.payload.brewId, action.payload.phaseId, guidanceErrorMessage(error)))),
  ))))
);

export const updateFermentationPhaseNoteEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.UPDATE_PHASE_NOTE),
  groupBy((action: any) => `${action.payload.brewId}/${action.payload.phaseId}`),
  mergeMap((group$: any) => group$.pipe(exhaustMap((action: any) => from(FermentationRepository.updatePhaseNote(action.payload.brewId, action.payload.phaseId, action.payload.note)).pipe(
    map(response => FermentationActions.updatePhaseNoteSuccess(action.payload.brewId, action.payload.phaseId, response.note ?? null)),
    catchError(error => of(FermentationActions.updatePhaseNoteFailure(action.payload.brewId, action.payload.phaseId, guidanceErrorMessage(error)))),
  ))))
);

export const createFermentationJournalEntryEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.CREATE_JOURNAL_ENTRY),
  groupBy((action: any) => action.payload.brewId),
  mergeMap((group$: any) => group$.pipe(exhaustMap((action: any) => from(FermentationRepository.createJournalEntry(action.payload.brewId, action.payload.entry)).pipe(
    map(entry => FermentationActions.createJournalEntrySuccess(action.payload.brewId, entry)),
    catchError(error => of(FermentationActions.createJournalEntryFailure(action.payload.brewId, guidanceErrorMessage(error)))),
  ))))
);

export const updateFermentationJournalEntryEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.UPDATE_JOURNAL_ENTRY),
  groupBy((action: any) => `${action.payload.brewId}/${action.payload.entryId}`),
  mergeMap((group$: any) => group$.pipe(exhaustMap((action: any) => from(FermentationRepository.updateJournalEntry(action.payload.brewId, action.payload.entryId, action.payload.entry)).pipe(
    map(entry => FermentationActions.updateJournalEntrySuccess(action.payload.brewId, entry)),
    catchError(error => of(FermentationActions.updateJournalEntryFailure(action.payload.brewId, action.payload.entryId, guidanceErrorMessage(error)))),
  ))))
);

export const deleteFermentationJournalEntryEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.DELETE_JOURNAL_ENTRY),
  groupBy((action: any) => `${action.payload.brewId}/${action.payload.entryId}`),
  mergeMap((group$: any) => group$.pipe(exhaustMap((action: any) => from(FermentationRepository.deleteJournalEntry(action.payload.brewId, action.payload.entryId)).pipe(
    map(() => FermentationActions.deleteJournalEntrySuccess(action.payload.brewId, action.payload.entryId)),
    catchError(error => of(FermentationActions.deleteJournalEntryFailure(action.payload.brewId, action.payload.entryId, guidanceErrorMessage(error)))),
  ))))
);

export const fermentationEpics = [loadFermentationEpic, refreshFermentationDevicesEpic, refreshFermentationActionsEpic, createMeasurementEpic, requestTemperatureEpic, completeFermentationActionEpic, skipFermentationActionEpic, assignDeviceEpic, unassignDeviceEpic, updateDeviceDisplayNameEpic, fermentationGatewayWebSocketEpic, refreshFermentationAfterGatewayStatusEpic, refreshFermentationAfterGatewayDataEpic, recoverMeasurementsAfterReconnectEpic, recoverMeasurementsEpic, loadBubbleActivityEpic, loadFermentationGuidanceEpic, refreshFermentationPhasesEpic, saveFermentationPlanEpic, addFermentationTemperatureChangeEpic, updateFermentationPhaseNoteEpic, createFermentationJournalEntryEpic, updateFermentationJournalEntryEpic, deleteFermentationJournalEntryEpic];
