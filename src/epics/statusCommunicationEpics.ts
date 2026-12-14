import {EMPTY, from, interval, of, timer} from 'rxjs';
import {catchError, distinctUntilChanged, exhaustMap, expand, filter, finalize, map, mergeMap, switchMap, take, takeUntil, tap} from 'rxjs/operators';
import {ofType, StateObservable} from 'redux-observable';
import {ApplicationActions, ProductionActions as Actions} from '../actions/actions';
import {dataCollector} from '../utils/DataCollector/dataCollector';
import {PROCESS_REALTIME_ENABLED} from '../utils/brewingStatus/snapshot';
import {isProcessActive} from '../utils/brewingStatus/selectors';
import type {RootState} from '../reducers/rootReducer';
import {requestBrewingStatus$} from '../utils/brewingStatus/request';
import {monotonicNow, revisionValid, sameProcess} from '../utils/brewingStatus/streams';
import {controllerDiagnostic} from '../utils/controllerDiagnostics';
import {controllerRetryDelay} from '../utils/controllerRetry';
import {waterActive} from '../utils/brewingStatus/waterSnapshot';

type State = {value: RootState};
const terminal = (state: State) => {
  const status = state.value.productionReducer.brewingStatus;
  return status !== undefined && !isProcessActive(status);
};
const recoverStatus = (state: State, trigger: string) => {
  const {brewingStatus, isPollingRunning} = state.value.productionReducer;
  if (isPollingRunning) return EMPTY;
  if (!isProcessActive(brewingStatus)) return of(Actions.requestStatusSync(trigger));
  controllerDiagnostic('recovery-start', {resource: 'status', trigger, polling: true});
  return of(Actions.startPolling());
};

/** Share one repair read until it completes or a socket lifecycle change invalidates it. */
export const synchronizeStatusEpic$ = (action$: any, state$: State) => action$.pipe(
  ofType(Actions.ActionTypes.STATUS_RESYNC_REQUEST),
  exhaustMap((action: Actions.CommunicationAction) => {
    const generation = state$.value.productionReducer.communication.generation;
    const started = monotonicNow();
    let resources = 0;
    const trigger = action.payload?.trigger ?? 'status-resync';
    controllerDiagnostic('recovery-start', {resource: 'status', trigger});
    return requestBrewingStatus$(8000).pipe(
      takeUntil(action$.pipe(ofType(Actions.ActionTypes.SOCKET_CONNECTION_CHANGED))),
      filter(() => generation === state$.value.productionReducer.communication.generation),
      tap(({brewingStatus}) => {resources = brewingStatus ? 1 : 0;}),
      map(({brewingStatus}) => brewingStatus
        ? Actions.setBrewingStatus(brewingStatus, 'sync', generation)
        : {type: Actions.ActionTypes.STATUS_READ_FAILED}),
      catchError(() => of({type: Actions.ActionTypes.STATUS_READ_FAILED})),
      finalize(() => controllerDiagnostic('recovery-complete', {resource: 'status', trigger, durationMs: Math.round(monotonicNow() - started), resources})),
    );
  }),
);

export const statusSocketLifecycleEpic$ = (action$: any, state$: State) => action$.pipe(
  ofType(Actions.ActionTypes.SOCKET_CONNECTION_CHANGED),
  switchMap((action: Actions.SocketConnectionChanged) => action.payload.connected
    ? timer(2000).pipe(
        filter(() => state$.value.productionReducer.communication.phase !== 'Synchronized'),
        mergeMap(() => recoverStatus(state$, 'missing-snapshot')),
      )
    : recoverStatus(state$, 'disconnect')),
);

export const statusAvailabilityEpic$ = (action$: any, state$: State) => action$.pipe(
  ofType(Actions.ActionTypes.IS_BACKEND_AVAILABLE),
  map((action: Actions.IsBackendAvailable) => action.payload.isBackenAvailable.isBackenAvailable),
  distinctUntilChanged<boolean>(),
  filter(available => available === true && state$.value.productionReducer.communication.phase !== 'Synchronized'),
  mergeMap(() => recoverStatus(state$, 'http-available')),
);

export const statusRecoveryEpic$ = (action$: any, state$: State) => action$.pipe(
  ofType(Actions.ActionTypes.STATUS_STREAM_STALE),
  filter(() => state$.value.productionReducer.communication.phase !== 'Synchronized'),
  mergeMap(() => recoverStatus(state$, 'stream-stale')),
);

/** Discover external operations when HTTP works but the realtime connection is absent. */
export const disconnectedControllerRecoveryEpic$ = (action$: any, state$: StateObservable<RootState>) => action$.pipe(
  ofType(Actions.ActionTypes.CHECK_IS_BACKEND_AVAILABLE),
  take(1),
  switchMap(() => state$.pipe(
    map(({productionReducer}) => productionReducer.isBackenAvailable && !productionReducer.socketConnection.connected),
    distinctUntilChanged(),
    switchMap(needsRecovery => needsRecovery ? timer(controllerRetryDelay(0)).pipe(
      expand((_, attempt) => timer(controllerRetryDelay(attempt + 1))),
      filter(() => navigator.onLine),
      mergeMap(() => {
        const {isPollingRunning, waterStatus, waterCommand} = state$.value.productionReducer;
        const actions = [];
        if (!isPollingRunning) actions.push(Actions.requestStatusSync('socket-unavailable'));
        if (!waterActive(waterStatus) && !waterCommand?.active) {
          actions.push({type: Actions.ActionTypes.WATER_RESYNC_REQUEST, payload: {trigger: 'socket-unavailable'}});
        }
        return actions;
      }),
    ) : EMPTY),
  )),
);

export const statusWatchdogEpic$ = (action$: any, state$: State) => action$.pipe(
  ofType(ApplicationActions.ActionTypes.APPLICATION_START),
  switchMap(() => interval(5000).pipe(
    filter(() => PROCESS_REALTIME_ENABLED && state$.value.productionReducer.socketConnection.connected
      && state$.value.productionReducer.communication.phase === 'Synchronized'
      && monotonicNow() - state$.value.productionReducer.communication.lastMessageAt > 40000),
    map(() => ({type: Actions.ActionTypes.STATUS_STREAM_STALE})),
  )),
);

export const statusHeartbeatEpic$ = (action$: any, state$: State) => action$.pipe(
  ofType(Actions.ActionTypes.STATUS_HEARTBEAT),
  mergeMap((action: any) => {
    if (!PROCESS_REALTIME_ENABLED) return EMPTY;
    const state = state$.value.productionReducer;
    const current = state.brewingStatus?.snapshotMetadata;
    const heartbeat = action.payload;
    if (!current || typeof heartbeat?.controllerEpoch !== 'string' || !Number.isSafeInteger(heartbeat.revision)
      || state.communication.retiredEpochs.includes(heartbeat.controllerEpoch)) return EMPTY;
    if (heartbeat.schemaVersion === 1 && heartbeat.telemetryRevision !== undefined) {
      if (!revisionValid(heartbeat.stateRevision) || !revisionValid(heartbeat.telemetryRevision)) return EMPTY;
      const actions: any[] = [];
      if (!sameProcess(current, heartbeat) || heartbeat.stateRevision !== current.stateRevision
        || heartbeat.telemetryRevision > (state.telemetry?.telemetryRevision ?? -1)) actions.push(Actions.requestStatusSync('revision-gap'));
      const water = state.waterStatus.snapshotMetadata;
      if (revisionValid(heartbeat.waterFillingRevision) && (!water || heartbeat.controllerEpoch !== water.controllerEpoch
        || heartbeat.waterFillingRevision > water.waterFillingRevision)) actions.push({type: Actions.ActionTypes.WATER_STREAM_STALE});
      if (state.communication.phase === 'Synchronized' && state.isPollingRunning) actions.push(Actions.stopPolling());
      return from(actions);
    }
    if (heartbeat.controllerEpoch !== current.controllerEpoch || heartbeat.revision > current.revision) {
      return of(Actions.requestStatusSync('revision-gap'));
    }
    return state.communication.phase === 'Synchronized' && state.isPollingRunning ? of(Actions.stopPolling()) : EMPTY;
  }),
);

/** Side effects run only after the reducer accepted the exact status object. */
export const acceptedStatusEffectsEpic$ = (action$: any, state$: State) => {
  let collectedProcess: string | undefined;
  let collectedStatus: unknown;
  let collectedTelemetry: unknown;
  let observedActiveSession: string | undefined;
  return action$.pipe(
    ofType(Actions.ActionTypes.SET_BREWING_STATUS, Actions.ActionTypes.TELEMETRY_RECEIVED),
    mergeMap((action: any) => {
      const state = state$.value.productionReducer;
      const inputStatus = action.type === Actions.ActionTypes.SET_BREWING_STATUS ? action.payload.brewingStatus : undefined;
      const status = state.brewingStatus;
      const telemetry = state.telemetry;
      const versionBefore = dataCollector.getTimelineSnapshot().version;
      const acceptedTelemetry = action.type === Actions.ActionTypes.TELEMETRY_RECEIVED && telemetry
        && action.payload.generation === state.communication.generation
        && sameProcess(telemetry, action.payload.data)
        && telemetry.telemetryRevision === action.payload.data.telemetryRevision
        && telemetry !== collectedTelemetry;
      const acceptedSnapshot = inputStatus && (inputStatus === status || (telemetry !== collectedTelemetry
        && (action.payload.generation === undefined || action.payload.generation === state.communication.generation)
        && sameProcess(inputStatus.snapshotMetadata, status?.snapshotMetadata)
        && inputStatus.snapshotMetadata?.stateRevision === status?.snapshotMetadata?.stateRevision
        && inputStatus.snapshotMetadata?.telemetryRevision === telemetry?.telemetryRevision));
      if (status && (acceptedSnapshot || acceptedTelemetry) && (status !== collectedStatus || telemetry !== collectedTelemetry)) {
        const metadata = status.snapshotMetadata;
        const process = metadata ? `${metadata.controllerEpoch}/${metadata.processInstanceId}` : undefined;
        if (collectedProcess && process && process !== collectedProcess && !status.timeline) dataCollector.reset();
        collectedProcess = process;
        collectedStatus = status;
        collectedTelemetry = telemetry;
        dataCollector.setBrewingStatus(telemetry && sameProcess(telemetry, metadata) && telemetry.stateRevision === metadata?.stateRevision
          ? {...status, temperature: telemetry.temperature, elapsedTime: telemetry.elapsedTime} : status);
      }
      const sideEffects: any[] = [];
      if (dataCollector.getTimelineSnapshot().version !== versionBefore) sideEffects.push({type: Actions.ActionTypes.HISTORY_UPDATED,
        payload: {version: dataCollector.getTimelineSnapshot().version}});
      const incoming = inputStatus?.snapshotMetadata;
      const current = state.brewingStatus?.snapshotMetadata;
      if (incoming && current && incoming.controllerEpoch !== current.controllerEpoch
        && !state.communication.retiredEpochs.includes(incoming.controllerEpoch)) return of(Actions.requestStatusSync('controller-epoch'));
      if (acceptedSnapshot && status) {
        const metadata = status.snapshotMetadata;
        const session = isProcessActive(status)
          ? metadata ? `${metadata.controllerEpoch}/${metadata.processInstanceId}` : 'legacy-active'
          : undefined;
        if (session && session !== observedActiveSession && action.payload.source === 'sync' && !state.socketConnection.connected) {
          sideEffects.push(Actions.brewSessionRunningReceived());
        }
        observedActiveSession = session;
      }
      const acceptedTerminal = inputStatus === status && terminal(state$);
      if (acceptedTerminal || (state.communication.phase === 'Synchronized' && state.isPollingRunning)) {
        return from([...sideEffects, Actions.stopPolling()]);
      }
      if (status === state.brewingStatus && status?.process.state === 'ACTIVE' && !state.isPollingRunning) return from([...sideEffects, Actions.startPolling(action.payload?.source === 'sync')]);
      return from(sideEffects);
    }),
  );
};

export const confirmationSyncEpic$ = (action$: any, state$: State) => action$.pipe(
  ofType(Actions.ActionTypes.CONFIRM),
  switchMap(() => timer(5000).pipe(
    takeUntil(action$.pipe(filter(() => !state$.value.productionReducer.isConfirmPending))),
    filter(() => state$.value.productionReducer.isConfirmPending),
    mergeMap(() => from([{type: Actions.ActionTypes.CONFIRM_SYNC_WAIT}, Actions.requestStatusSync('confirm-pending')])),
  )),
);

export const statusCommunicationEpics = [synchronizeStatusEpic$, statusSocketLifecycleEpic$, statusAvailabilityEpic$,
  statusRecoveryEpic$, disconnectedControllerRecoveryEpic$, statusWatchdogEpic$, statusHeartbeatEpic$, acceptedStatusEffectsEpic$, confirmationSyncEpic$];
