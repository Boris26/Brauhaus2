import axios from 'axios';
import {ofType} from 'redux-observable';
import {defer, EMPTY, from, Observable, of} from 'rxjs';
import {coalesceLatestMap} from '../utils/coalesceLatestMap';
import {catchError, distinctUntilChanged, exhaustMap, filter, groupBy, map, mergeMap, switchMap, take} from 'rxjs/operators';
import {FermentationActions, FermentationActionTypes} from '../actions/fermentation.actions';
import {FermentationRepository} from '../repositorys/FermentationRepository';
import {FermentationGatewayWebSocketController, FermentationGatewayMessage, validGatewayRecovery} from '../utils/FermentationGatewayWebSocketController';
import {RootState} from '../reducers/rootReducer';
import {BubbleActivityRange, mapBubbleActivity, mapFermentationMeasurement} from '../model/Fermentation';
import {ApplicationActions} from '../actions/actions';
import {gatewayAssignmentMismatch, refreshFermentationAfterGatewayDataEpic} from './fermentationGatewayRecoveryEpic';
import {debugMetrics} from '../utils/debugMetrics';
import {FinishedBrew} from '../model/FinishedBrew';
import {eBrewState} from '../enums/eBrewState';
import {fermentationChartWindow, fermentationStartTime} from '../utils/fermentationCharts';

export {refreshFermentationAfterGatewayDataEpic} from './fermentationGatewayRecoveryEpic';

let gatewayController: FermentationGatewayWebSocketController | null = null;

const readRecovery = async <T>(resource: string, read: () => Promise<T>): Promise<T> => {
  const started = performance.now();
  let success = false;
  try {
    const value = await read();
    success = true;
    return value;
  } finally {
    debugMetrics.communicationEvent('fermentation-gateway', 'recovery-read-finished', {
      resource, requests: 1, durationMs: Math.round(performance.now() - started), success,
    });
  }
};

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

export const refreshFermentationDevicesEpic = (action$: any, state$?: {value: RootState}) => action$.pipe(
  ofType(FermentationActionTypes.REFRESH_DEVICES),
  coalesceLatestMap(() => {
    const loading = () => Boolean(state$?.value.fermentationReducer.loadingIds.length);
    const ready$: Observable<unknown> = loading() ? action$.pipe(ofType(FermentationActionTypes.LOAD_SUCCESS, FermentationActionTypes.LOAD_FAILURE), filter(() => !loading()), take(1)) : of(null);
    return ready$.pipe(switchMap(() => from(FermentationRepository.getDevices())),
    map(devices => FermentationActions.refreshDevicesSuccess(devices)),
    catchError(() => of(ApplicationActions.openErrorDialog(true, 'Sensorstatus nicht verfügbar', 'Die Sensorzuordnungen konnten nicht aktualisiert werden. Bitte lade die Ansicht erneut.')))
    );
  }),
);

export const refreshFermentationActionsEpic = (action$: any, state$: {value: RootState}) => action$.pipe(
  ofType(FermentationActionTypes.REFRESH_ACTIONS),
  groupBy((action: any) => action.payload.brewId),
  mergeMap((group$: any) => group$.pipe(coalesceLatestMap((action: any) => {
    const {brewId, background} = action.payload;
    const forBrew = filter((event: any) => event.payload.brewId === brewId);
    // An invalidation during the aggregate read must be applied after its snapshot.
    const ready$ = state$.value.fermentationReducer.loadingIds.includes(brewId)
      ? action$.pipe(ofType(FermentationActionTypes.LOAD_SUCCESS, FermentationActionTypes.LOAD_FAILURE), forBrew, take(1))
      : of(null);
    return ready$.pipe(switchMap(() => {
      const read = () => FermentationRepository.getActions(brewId);
      return from(background ? readRecovery('recipe-actions', read) : read()).pipe(
        map(actions => FermentationActions.refreshActionsSuccess(brewId, actions)),
        catchError(() => background ? of(FermentationActions.refreshActionsFailure(brewId))
          : of(ApplicationActions.openErrorDialog(true, 'Gärungsaktionen nicht verfügbar', 'Die Gärungsaktionen konnten nicht aktualisiert werden. Bitte lade die Ansicht erneut.'))),
      );
    }));
  }))),
);

export const createMeasurementEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.CREATE_MEASUREMENT),
  groupBy((action: any) => action.payload.measurement.finishedBeerId),
  mergeMap((group$: any) => group$.pipe(exhaustMap((action: any) => {
    const brewId = action.payload.measurement.finishedBeerId;
    return from(FermentationRepository.createMeasurement(action.payload.measurement)).pipe(
      map(measurement => FermentationActions.createMeasurementSuccess(brewId, measurement)),
      catchError(error => of(FermentationActions.createMeasurementFailure(brewId, manualMeasurementError(error))))
    );
  })))
);

const manualMeasurementError = (error: unknown): string => {
  if (!axios.isAxiosError(error) || !error.response) return guidanceErrorMessage(error);
  const {response} = error;
  if (response.status === 403) {
    if (response.headers?.['x-braumeister-access-boundary'] === 'caddy-lan') {
      return 'HTTP 403 · Caddy hat die Verbindung aufgrund der LAN-Zugriffsregel abgelehnt.';
    }
    if (response.data?.error === 'Origin is not allowed') {
      return 'HTTP 403 · BeerDataStore hat die Browser-Origin abgelehnt.';
    }
  }
  const detail = guidanceErrorMessage(error);
  return detail === error.message ? `HTTP ${response.status}` : `HTTP ${response.status} · ${detail}`;
};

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
    case 'STALE_ASSIGNMENT': return 'Die Sensorzuordnung hat sich während der Anfrage geändert. Bitte den Sensorstatus aktualisieren.';
    case 'SEQUENCE_CONFLICT': return 'Der Sensor hat eine widersprüchliche Messnachricht gesendet. Die Messung wurde nicht übernommen.';
    case 'INVALID_MEASUREMENT': return 'Der Sensor hat einen ungültigen Messwert geliefert.';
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
  const withRecovery = <T>(action: T) => validGatewayRecovery(message.recovery)
    ? {...action, meta: {gatewayRecovery: message.recovery}} : action;
  switch (message.type) {
    case 'FERMENTATION_GATEWAY_SNAPSHOT':
      return withRecovery(FermentationActions.gatewaySnapshotReceived(message.sensors));
    case 'FERMENTATION_SENSOR_STATUS_CHANGED':
      return FermentationActions.gatewaySensorStatusChanged(message.sensor);
    case 'FERMENTATION_SENSOR_RUNTIME_CHANGED':
      return FermentationActions.gatewaySensorRuntimeChanged(message.deviceUid, message.measurementState, message.updatedAt);
    case 'FERMENTATION_SENSOR_CAPABILITIES_CHANGED':
      return FermentationActions.gatewayCapabilitiesChanged(message.deviceUid, message.capabilities);
    case 'FERMENTATION_MEASUREMENT_RECORDED':
    case 'FERMENTATION_MEASUREMENT_CREATED':
      return withRecovery(FermentationActions.measurementsReceived(message.beerId, [mapFermentationMeasurement({...message.measurement, beerId: message.beerId})]));
    case 'FERMENTATION_BUBBLE_ACTIVITY_RECORDED':
      return withRecovery(FermentationActions.bubbleActivityReceived(message.beerId, mapBubbleActivity(message.activity)));
    case 'FERMENTATION_DATA_CHANGED':
      if (message.change === 'BUBBLE_ACTIVITY' && message.activity) {
        return withRecovery(FermentationActions.bubbleActivityReceived(message.beerId, mapBubbleActivity(message.activity)));
      }
      return withRecovery(FermentationActions.gatewayDataChanged(message.beerId, message.change));
  }
};

export const fermentationGatewayWebSocketEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.GATEWAY_CONNECT, FermentationActionTypes.GATEWAY_DISCONNECT),
  distinctUntilChanged((first: any, next: any) => first.type === next.type),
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

/** Refresh persisted device metadata only if the gateway reports a different assignment. */
export const refreshFermentationAfterGatewayStatusEpic = (action$: any, state$: {value: RootState}) => action$.pipe(
  ofType(FermentationActionTypes.GATEWAY_SENSOR_STATUS_CHANGED, FermentationActionTypes.GATEWAY_CAPABILITIES_CHANGED),
  filter((action: any) => {
    const state = state$.value.fermentationReducer;
    const details = Object.values(state.byBrewId);
    if (!details.length && !state.loadingIds.length) return false;
    const devices = details.flatMap(detail => detail.devices);
    if (action.type === FermentationActionTypes.GATEWAY_CAPABILITIES_CHANGED) {
      return !devices.some(device => device.deviceUid === action.payload.deviceUid);
    }
    return gatewayAssignmentMismatch([action.payload.sensor], devices);
  }),
  map(() => FermentationActions.refreshDevices()),
);

export const recoverMeasurementsEpic = (action$: any, state$: {value: RootState}) => action$.pipe(
  ofType(FermentationActionTypes.RECOVER_MEASUREMENTS),
  groupBy((action: any) => action.payload.brewId),
  mergeMap((group$: any) => group$.pipe(coalesceLatestMap((action: any) => {
    const {brewId} = action.payload;
    const ready$ = state$.value.fermentationReducer.loadingIds.includes(brewId)
      ? action$.pipe(ofType(FermentationActionTypes.LOAD_SUCCESS, FermentationActionTypes.LOAD_FAILURE), filter((event: any) => event.payload.brewId === brewId), take(1)) : of(null);
    return ready$.pipe(switchMap(() => defer(async () => {
      const cursor = state$.value.fermentationReducer.measurementCursors?.[brewId];
      try {
        const measurements = await readRecovery('measurements', () => FermentationRepository.getMeasurementsAfter(brewId, cursor));
        const warning = measurements.length && !measurements.at(-1)?.createdAt ? 'Der Server liefert keinen Persistenzcursor. Bei Verbindungsabbrüchen wird die Messhistorie vollständig abgeglichen.' : undefined;
        return FermentationActions.recoverMeasurementsSuccess(brewId, measurements, warning);
      } catch (error) {
        if (!cursor || !axios.isAxiosError(error) || ![400, 404, 422].includes(error.response?.status ?? 0)) throw error;
        const measurements = await readRecovery('measurements-fallback', () => FermentationRepository.getMeasurementsAfter(brewId));
        return FermentationActions.recoverMeasurementsSuccess(brewId, measurements, 'Der gespeicherte Cursor wurde nicht akzeptiert. Die Messhistorie wurde vollständig abgeglichen.');
      }
    })), catchError(error => of(FermentationActions.recoverMeasurementsFailure(brewId, guidanceErrorMessage(error)))));
  }))),
);

export const bubbleActivityBounds = (range: BubbleActivityRange, now = new Date(), brew?: FinishedBrew, guidance?: RootState['fermentationReducer']['guidanceByBrewId'][string]): {from?: string; to?: string} => {
  if (range === 'all') return {};
  const start = brew ? fermentationStartTime(brew, guidance, now.getTime()) : undefined;
  const end = brew?.state === eBrewState.FINISHED && brew.endDate ? new Date(brew.endDate).getTime() : undefined;
  const window = fermentationChartWindow(range, now.getTime(), start, end);
  return {from: new Date(window.from).toISOString(), to: new Date(window.to).toISOString()};
};

export const loadBubbleActivityEpic = (action$: any, state$?: {value: RootState}) => action$.pipe(
  ofType(FermentationActionTypes.LOAD_BUBBLE_ACTIVITY),
  groupBy((action: any) => action.payload.brewId),
  mergeMap((group$: any) => group$.pipe(coalesceLatestMap((action: any) => {
    const {brewId, range, incremental} = action.payload;
    const brew = state$?.value.beerDataReducer?.finishedBrews?.find(value => value.id === brewId);
    const bounds = bubbleActivityBounds(range, new Date(), brew, state$?.value.fermentationReducer.guidanceByBrewId?.[brewId]);
    const bubble = state$?.value.fermentationReducer.bubbleActivityByBrewId[brewId];
    const afterId = incremental && bubble && bubble.loadedRange === range ? bubble.cursor : undefined;
    return defer(async () => {
      try {
        // Do not advance an ID cursor past a temporarily future-dated window.
        // The shared chart domain hides future points; REST reads have no upper cutoff.
        const read = () => FermentationRepository.getBubbleActivity(brewId, bounds.from, undefined, afterId);
        const activity = incremental ? await readRecovery('activity', read) : await read();
        const warning = incremental && !afterId ? 'Gäraktivität wurde für den gewählten Zeitraum abgeglichen; kein bestätigter Aktivitätscursor vorhanden.' : undefined;
        return FermentationActions.loadBubbleActivitySuccess(brewId, range, activity, bounds.from, warning);
      } catch (error) {
        if (!afterId || !axios.isAxiosError(error) || ![400, 404, 422].includes(error.response?.status ?? 0)) throw error;
        const activity = await readRecovery('activity-fallback', () => FermentationRepository.getBubbleActivity(brewId, bounds.from));
        return FermentationActions.loadBubbleActivitySuccess(brewId, range, activity, bounds.from, 'Der Server unterstützt die Nachholung per Aktivitätscursor nicht. Der gewählte Zeitraum wurde abgeglichen.');
      }
    }).pipe(
      catchError(error => of(FermentationActions.loadBubbleActivityFailure(brewId, range, error.message)))
    );
  })))
);

export const loadFermentationGuidanceEpic = (action$: any, state$?: {value: RootState}) => action$.pipe(
  ofType(FermentationActionTypes.LOAD_GUIDANCE),
  groupBy((action: any) => action.payload.brewId),
  mergeMap((group$: any) => group$.pipe(coalesceLatestMap((action: any) => {
    const {brewId, recovery} = action.payload;
    const pending = () => state$?.value.fermentationReducer.guidancePendingIds.some(id => id.startsWith(`${brewId}/`));
    const ready$ = pending() ? action$.pipe(filter(() => !pending()), take(1)) : of(null);
    return ready$.pipe(switchMap(() => defer(() => {
      const revisions = state$?.value.fermentationReducer.guidanceRevisions?.[brewId];
      const recipe = state$?.value.fermentationReducer.guidanceByBrewId[brewId]?.recipe;
      const read = <T>(resource: string, request: () => Promise<T>) =>
        guidanceResource(recovery ? readRecovery(resource, request) : request());
      return from(Promise.all([
        recovery && recipe?.status === 'loaded' ? Promise.resolve(recipe) : read('fermentation-recipe', () => FermentationRepository.getRecipeGuidance(brewId)),
        read('fermentation-plan', () => FermentationRepository.getPlan(brewId)),
        read('fermentation-phases', () => FermentationRepository.getPhaseHistory(brewId)),
        read('fermentation-journal', () => FermentationRepository.getJournal(brewId)),
      ])).pipe(map(([recipe, plan, phases, journal]) => FermentationActions.loadGuidanceResult(brewId, {recipe, plan, phases, journal}, revisions)));
    })));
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

export const fermentationEpics = [loadFermentationEpic, refreshFermentationDevicesEpic, refreshFermentationActionsEpic, createMeasurementEpic, requestTemperatureEpic, completeFermentationActionEpic, skipFermentationActionEpic, assignDeviceEpic, unassignDeviceEpic, updateDeviceDisplayNameEpic, fermentationGatewayWebSocketEpic, refreshFermentationAfterGatewayStatusEpic, refreshFermentationAfterGatewayDataEpic, recoverMeasurementsEpic, loadBubbleActivityEpic, loadFermentationGuidanceEpic, refreshFermentationPhasesEpic, saveFermentationPlanEpic, addFermentationTemperatureChangeEpic, updateFermentationPhaseNoteEpic, createFermentationJournalEntryEpic, updateFermentationJournalEntryEpic, deleteFermentationJournalEntryEpic];
