import {ofType} from 'redux-observable';
import {EMPTY, from, Observable, of} from 'rxjs';
import {catchError, exhaustMap, groupBy, map, mergeMap, switchMap} from 'rxjs/operators';
import {FermentationActions, FermentationActionTypes} from '../actions/fermentation.actions';
import {FermentationRepository} from '../repositorys/FermentationRepository';
import {FermentationGatewayWebSocketController, FermentationGatewayMessage} from '../utils/FermentationGatewayWebSocketController';
import {RootState} from '../reducers/rootReducer';
import {BubbleActivityRange, mapBubbleActivity, mapFermentationMeasurement} from '../model/Fermentation';
import {BeerActions} from '../actions/actions';

let gatewayController: FermentationGatewayWebSocketController | null = null;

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

export const requestTemperatureEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.REQUEST_TEMPERATURE),
  groupBy((action: any) => action.payload.brewId),
  mergeMap((group$: any) => group$.pipe(exhaustMap((action: any) => {
    const {brewId} = action.payload;
    if (!gatewayController) {
      return of(FermentationActions.temperatureRequestFinished(brewId, {error: 'GATEWAY_DISCONNECTED'}));
    }
    return from(gatewayController.requestTemperature(brewId)).pipe(
      map(measurement => FermentationActions.temperatureRequestFinished(brewId, {measurement: mapFermentationMeasurement(measurement)})),
      catchError(error => of(FermentationActions.temperatureRequestFinished(brewId, {error: error.message}))),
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
      mergeMap(() => of(FermentationActions.skipActionSuccess(action.payload.brewId, action.payload.actionId), FermentationActions.load(action.payload.brewId))),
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
  if ('measurement' in message) return FermentationActions.measurementsReceived(message.beerId, [mapFermentationMeasurement(message.measurement)]);
  if (message.type === 'FERMENTATION_BUBBLE_ACTIVITY_RECORDED') return FermentationActions.bubbleActivityReceived(message.beerId, mapBubbleActivity(message.activity));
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
export const refreshFermentationAfterGatewayDataEpic = (action$: any, _state$: {value: RootState}) => action$.pipe(
  ofType(FermentationActionTypes.GATEWAY_DATA_CHANGED),
  mergeMap((action: any) => {
    const {change} = action.payload;
    const actions: any[] = [];
    if (change === 'STATE') actions.push(BeerActions.getFinishedBeers(true));
    // Legacy invalidations are intentionally not translated into full-history reads.
    return actions.length ? of(...actions) : EMPTY;
  }),
);

export const recoverMeasurementsAfterReconnectEpic = (action$: any, state$: {value: RootState}) => action$.pipe(
  ofType(FermentationActionTypes.GATEWAY_CONNECTION_CHANGED),
  mergeMap((action: any) => {
    if (!action.payload.connected) return EMPTY;
    return from(Object.entries(state$.value.fermentationReducer.byBrewId)).pipe(
      map(([brewId, details]) => {
        const latest = details.measurements.reduce((latest, measurement) => {
          if (!measurement.createdAt) return latest.createdAt ? latest : measurement;
          if (!latest.createdAt) return measurement;
          // Use BeerDataStore's text ordering and retain sub-millisecond precision.
          return measurement.createdAt > latest.createdAt
            || (measurement.createdAt === latest.createdAt && Number(measurement.id) > Number(latest.id))
            ? measurement : latest;
        }, {id: undefined, createdAt: undefined} as {id?: string; createdAt?: string});
        return FermentationActions.recoverMeasurements(brewId, latest.id, latest.createdAt);
      }),
    );
  }),
);

export const recoverMeasurementsEpic = (action$: any) => action$.pipe(
  ofType(FermentationActionTypes.RECOVER_MEASUREMENTS),
  groupBy((action: any) => action.payload.brewId),
  mergeMap((group$: any) => group$.pipe(switchMap((action: any) =>
    from(action.payload.afterTimestamp
      ? FermentationRepository.getMeasurementsAfter(action.payload.brewId, action.payload.afterId, action.payload.afterTimestamp)
      : FermentationRepository.getMeasurementsAfter(action.payload.brewId, action.payload.afterId)).pipe(
      map(measurements => FermentationActions.measurementsReceived(action.payload.brewId, measurements)),
      catchError(() => EMPTY),
    )
  ))),
);

export const bubbleActivityBounds = (range: BubbleActivityRange, now = new Date()): {from?: string; to?: string} => {
  if (range === 'all') return {};
  const hours = range === '6h' ? 6 : range === '24h' ? 24 : 7 * 24;
  return {from: new Date(now.getTime() - hours * 60 * 60 * 1000).toISOString(), to: now.toISOString()};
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

export const fermentationEpics = [loadFermentationEpic, createMeasurementEpic, requestTemperatureEpic, completeFermentationActionEpic, skipFermentationActionEpic, assignDeviceEpic, unassignDeviceEpic, updateDeviceDisplayNameEpic, fermentationGatewayWebSocketEpic, refreshFermentationAfterGatewayStatusEpic, refreshFermentationAfterGatewayDataEpic, recoverMeasurementsAfterReconnectEpic, recoverMeasurementsEpic, loadBubbleActivityEpic];
