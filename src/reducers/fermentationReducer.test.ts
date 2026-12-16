import {FermentationActions} from '../actions/fermentation.actions';
import {fermentationReducer, initialFermentationState} from './fermentationReducer';
import {mapFermentationMeasurement} from '../model/Fermentation';
import {gatewayMessageAction} from '../epics/fermentationEpics';

describe('fermentationReducer', () => {
  it('refreshes devices across cached brews without replacing measurement or action histories', () => {
    const details = {measurements: [], actions: [], devices: []};
    const loaded = fermentationReducer(initialFermentationState, FermentationActions.loadSuccess('b', details));
    const devices = [{deviceUid: 'sensor', deviceName: 'Frei', activeAssignment: null}];
    const refreshed = fermentationReducer(loaded, FermentationActions.refreshDevicesSuccess(devices));
    expect(refreshed.byBrewId.b.devices).toBe(devices);
    expect(refreshed.byBrewId.b.measurements).toBe(details.measurements);
    expect(refreshed.byBrewId.b.actions).toBe(details.actions);
    const actions = [{actionId: 'a', sourceType: 'DRY_HOP', status: 'PENDING' as const, due: true}];
    const withActions = fermentationReducer(refreshed, FermentationActions.refreshActionsSuccess('b', actions));
    expect(withActions.byBrewId.b.actions).toBe(actions);
    expect(withActions.byBrewId.b.measurements).toBe(details.measurements);
    expect(withActions.byBrewId.b.devices).toBe(devices);
  });
  it('tracks display-name saving and errors per device without changing canonical details', () => {
    const requesting = fermentationReducer(initialFermentationState, FermentationActions.updateDeviceDisplayName('sensor-a', 'brew', 'Garage'));
    expect(requesting.updatingDeviceDisplayNameIds).toEqual(['sensor-a']);
    const failed = fermentationReducer(requesting, FermentationActions.updateDeviceDisplayNameFailure('sensor-a', 'brew', 'Sensor-Alias konnte nicht gespeichert werden.'));
    expect(failed.updatingDeviceDisplayNameIds).toEqual([]);
    expect(failed.deviceDisplayNameErrors['sensor-a']).toBe('Sensor-Alias konnte nicht gespeichert werden.');
    expect(failed.byBrewId).toEqual({});
  });
  it('replaces a gateway snapshot and updates exactly one sensor status', () => {
    const first = {deviceUid: 'one', deviceName: 'FERM-1', status: 'UNASSIGNED' as const, updatedAt: '2026-09-11T07:23:11Z'};
    const second = {deviceUid: 'two', deviceName: 'FERM-2', status: 'REGISTERED' as const, updatedAt: '2026-09-11T07:23:11Z'};
    const snapshot = fermentationReducer(initialFermentationState, FermentationActions.gatewaySnapshotReceived([first, second]));
    expect(snapshot.sensorsByDeviceUid).toEqual({one: first, two: second});
    const assigned = {...first, status: 'ASSIGNED' as const};
    const changed = fermentationReducer(snapshot, FermentationActions.gatewaySensorStatusChanged(assigned));
    expect(changed.sensorsByDeviceUid).toEqual({one: assigned, two: second});
    expect(changed.sensorsByDeviceUid.two).toBe(snapshot.sensorsByDeviceUid.two);
  });
  it('requires a new gateway snapshot after reconnection', () => {
    const connected = fermentationReducer(initialFermentationState, FermentationActions.gatewayConnectionChanged(true));
    const snapshot = fermentationReducer(connected, FermentationActions.gatewaySnapshotReceived([{deviceUid: 'one', status: 'ASSIGNED', updatedAt: 'now'}]));
    expect(snapshot.gatewaySnapshotReady).toBe(true);
    const disconnected = fermentationReducer(snapshot, FermentationActions.gatewayConnectionChanged(false));
    const reconnected = fermentationReducer(disconnected, FermentationActions.gatewayConnectionChanged(true));
    expect(reconnected.gatewaySnapshotReady).toBe(false);
    expect(reconnected.sensorsByDeviceUid.one.status).toBe('ASSIGNED');
  });
  it('keeps snapshot runtime state and updates only that runtime state and timestamp', () => {
    const first = {deviceUid: 'one', deviceName: 'FERM-1', status: 'ASSIGNED' as const, beerId: 'brew-1', measurementState: 'PAUSED' as const, updatedAt: 'old'};
    const second = {deviceUid: 'two', deviceName: 'FERM-2', status: 'REGISTERED' as const, measurementState: 'IDLE' as const, updatedAt: 'old'};
    const snapshot = fermentationReducer(initialFermentationState, FermentationActions.gatewaySnapshotReceived([first, second]));
    expect(snapshot.sensorsByDeviceUid.one.measurementState).toBe('PAUSED');

    const running = fermentationReducer(snapshot, FermentationActions.gatewaySensorRuntimeChanged('one', 'RUNNING', 'running-at'));
    const paused = fermentationReducer(running, FermentationActions.gatewaySensorRuntimeChanged('one', 'PAUSED', 'paused-at'));
    const idle = fermentationReducer(paused, FermentationActions.gatewaySensorRuntimeChanged('one', 'IDLE', 'idle-at'));
    expect(running.sensorsByDeviceUid.one).toMatchObject({deviceName: 'FERM-1', status: 'ASSIGNED', beerId: 'brew-1', measurementState: 'RUNNING', updatedAt: 'running-at'});
    expect(paused.sensorsByDeviceUid.one.measurementState).toBe('PAUSED');
    expect(idle.sensorsByDeviceUid.one.measurementState).toBe('IDLE');
    expect(idle.sensorsByDeviceUid.two).toBe(snapshot.sensorsByDeviceUid.two);
  });
  it('discards the last runtime state when a disconnected status omits it', () => {
    const connected = {deviceUid: 'one', status: 'ASSIGNED' as const, measurementState: 'RUNNING' as const, updatedAt: 'old'};
    const state = fermentationReducer(initialFermentationState, FermentationActions.gatewaySnapshotReceived([connected]));
    const disconnected = fermentationReducer(state, FermentationActions.gatewaySensorStatusChanged({deviceUid: 'one', status: 'DISCONNECTED', updatedAt: 'new'}));
    expect(disconnected.sensorsByDeviceUid.one.measurementState).toBeUndefined();
  });
  it('does not optimistically add measurements', () => {
    const state = fermentationReducer(initialFermentationState, FermentationActions.createMeasurement({finishedBeerId: 'b', measuredAt: '', plato: 4}));
    expect(state.savingMeasurementIds).toEqual(['b']); expect(state.byBrewId.b).toBeUndefined();
  });
  it('keeps a saved manual measurement when an earlier read finishes later', () => {
    const reading = {id: 'm1', finishedBeerId: 'b', measuredAt: '2026-09-17T10:00:00Z', plato: 4, source: 'MANUAL' as const};
    const pending = fermentationReducer(initialFermentationState, FermentationActions.load('b'));
    const saved = fermentationReducer(pending, FermentationActions.createMeasurementSuccess('b', reading));
    const loaded = fermentationReducer(saved, FermentationActions.loadSuccess('b', {measurements: [], actions: [], devices: []}));
    expect(loaded.byBrewId.b.measurements).toEqual([reading]);
  });
  it('keeps manual save and history read errors independent', () => {
    const failed = fermentationReducer(initialFermentationState, FermentationActions.createMeasurementFailure('b', 'HTTP 403'));
    const loaded = fermentationReducer(failed, FermentationActions.loadSuccess('b', {measurements: [], actions: [], devices: []}));
    expect(loaded.measurementErrors?.b).toBe('HTTP 403');
    expect(loaded.errors.b).toBeUndefined();
  });
  it('appends canonical measurements once and preserves the existing array for duplicates', () => {
    const first = {id: 'm1', finishedBeerId: 'b', measuredAt: '2026-09-17T10:00:00Z', beerTemperatureC: 18, source: 'SENSOR' as const};
    const second = {...first, id: 'm2', measuredAt: '2026-09-17T10:01:00Z'};
    const loaded = fermentationReducer(initialFermentationState, FermentationActions.loadSuccess('b', {measurements: [first], actions: [], devices: []}));
    const appended = fermentationReducer(loaded, FermentationActions.measurementsReceived('b', [second]));
    const duplicate = fermentationReducer(appended, FermentationActions.measurementsReceived('b', [second]));
    expect(appended.byBrewId.b.measurements).toEqual([first, second]);
    expect(duplicate).toBe(appended);
  });
  it.each([true, false])('deduplicates request and live results in either arrival order: live first %s', liveFirst => {
    const dto = {id: 42, beerId: 'b', measuredAt: '2026-09-17T10:00:00Z', beerTemperatureC: 18, ambientTemperatureC: 17, source: 'SENSOR' as const};
    const measurement = mapFermentationMeasurement(dto);
    const details = {measurements: [], actions: [], devices: []};
    const loaded = fermentationReducer(initialFermentationState, FermentationActions.loadSuccess('b', details));
    const pending = fermentationReducer(loaded, FermentationActions.requestTemperature('b', 'sensor'));
    const live = gatewayMessageAction({type: 'FERMENTATION_MEASUREMENT_CREATED', beerId: 'b', measurement: dto});
    const success = FermentationActions.requestTemperatureSuccess('b', 'sensor', measurement);
    const first = fermentationReducer(pending, liveFirst ? live : success);
    const last = fermentationReducer(first, liveFirst ? success : live);
    expect(last.byBrewId.b.measurements).toEqual([measurement]);
    expect(last.byBrewId.b.actions).toBe(details.actions);
    expect(last.byBrewId.b.devices).toBe(details.devices);
    expect(last.temperatureRequests).toEqual({});
  });
  it('clears a failed temperature request and permits another attempt', () => {
    const pending = fermentationReducer(initialFermentationState, FermentationActions.requestTemperature('b', 'sensor'));
    const failed = fermentationReducer(pending, FermentationActions.requestTemperatureFailure('b', 'sensor', 'Zeitüberschreitung'));
    expect(failed.temperatureRequests).toEqual({});
    expect(failed.temperatureRequestErrors.b).toBe('Zeitüberschreitung');
    const retry = fermentationReducer(failed, FermentationActions.requestTemperature('b', 'sensor'));
    expect(retry.temperatureRequests.b).toBe('sensor');
    expect(retry.temperatureRequestErrors.b).toBe('');
  });
  it('merges initial REST, a newer recovery, and a live record without advancing the cursor to live data', () => {
    const first = {id: '9', finishedBeerId: 'b', measuredAt: '2026-09-17T10:00:00Z', createdAt: '2026-09-17T10:01:00Z', beerTemperatureC: 18, source: 'SENSOR' as const};
    const backfill = {...first, id: '10', measuredAt: '2026-09-16T08:00:00Z', createdAt: '2026-09-17T10:01:00.000001Z'};
    const live = {...first, id: '11', measuredAt: '2026-09-17T10:02:00Z', createdAt: '2026-09-17T10:03:00Z'};
    let state = fermentationReducer(initialFermentationState, FermentationActions.load('b'));
    state = fermentationReducer(state, FermentationActions.measurementsReceived('b', [live]));
    state = fermentationReducer(state, FermentationActions.recoverMeasurementsSuccess('b', [first, backfill]));
    state = fermentationReducer(state, FermentationActions.loadSuccess('b', {measurements: [first], actions: [], devices: []}));
    expect(state.byBrewId.b.measurements).toEqual([backfill, first, live]);
    expect(state.measurementCursors?.b).toEqual({id: '10', createdAt: backfill.createdAt});
    const recovered = fermentationReducer(state, FermentationActions.recoverMeasurementsSuccess('b', [live]));
    expect(recovered.byBrewId.b.measurements).toBe(state.byBrewId.b.measurements);
  });
  it('retains recovered measurements and their cursor when the aggregate load fails', () => {
    const row = {id: '10', finishedBeerId: 'b', measuredAt: '2026-09-17T10:00:00Z', createdAt: '2026-09-17T10:01:00Z', beerTemperatureC: 18, source: 'SENSOR' as const};
    const loading = fermentationReducer(initialFermentationState, FermentationActions.load('b'));
    const recovered = fermentationReducer(loading, FermentationActions.recoverMeasurementsSuccess('b', [row]));
    const failed = fermentationReducer(recovered, FermentationActions.loadFailure('b', 'HTTP 503'));
    expect(failed.bufferedMeasurements?.b).toEqual([row]);
    expect(failed.measurementCursors?.b).toEqual({id: '10', createdAt: row.createdAt});
    const reloaded = fermentationReducer(failed, FermentationActions.loadSuccess('b', {measurements: [], actions: [], devices: []}));
    expect(reloaded.byBrewId.b.measurements).toEqual([row]);
  });
  it('does not optimistically complete actions or assignments and exposes failures', () => {
    const completing = fermentationReducer(initialFermentationState, FermentationActions.completeAction('b', 'a'));
    expect(completing.completingActionIds).toEqual(['b/a']); expect(completing.byBrewId.b).toBeUndefined();
    const failed = fermentationReducer(completing, FermentationActions.completeActionFailure('b', 'a', 'HTTP 500'));
    expect(failed.completingActionIds).toEqual([]); expect(failed.completeActionErrors['b/a']).toBe('HTTP 500');
  });
  it('tracks assignment and unassignment independently per device', () => {
    const assigning = fermentationReducer(initialFermentationState, FermentationActions.assignDevice('one', 'b'));
    const parallel = fermentationReducer(assigning, FermentationActions.unassignDevice('two', 'b'));
    expect(parallel.assigningDeviceIds).toEqual(['one']);
    expect(parallel.unassigningDeviceIds).toEqual(['two']);
    const failed = fermentationReducer(parallel, FermentationActions.unassignDeviceFailure('two', 'b', 'HTTP 500'));
    expect(failed.unassigningDeviceIds).toEqual([]);
    expect(failed.assigningDeviceIds).toEqual(['one']);
    expect(failed.unassignmentErrors.b).toBe('HTTP 500');
  });
  it('immediately adopts the canonical action returned by successful completion', () => {
    const pending = {actionId: 'a', sourceType: 'DRY_HOP', status: 'PENDING' as const, due: true};
    const loaded = fermentationReducer(initialFermentationState, FermentationActions.loadSuccess('b', {actions: [pending], measurements: [], devices: []}));
    const requesting = fermentationReducer(loaded, FermentationActions.completeAction('b', 'a'));
    const canonical = {...pending, status: 'COMPLETED' as const, due: false, completedAt: '2026-09-13T10:00:00Z', contactEndsAt: '2026-09-16T10:00:00Z'};
    const completed = fermentationReducer(requesting, FermentationActions.completeActionSuccess('b', canonical));
    expect(completed.completingActionIds).toEqual([]);
    expect(completed.byBrewId.b.actions).toEqual([canonical]);
  });
  it('scopes simultaneous completion state to finished beer and action identity', () => {
    const first = fermentationReducer(initialFermentationState, FermentationActions.completeAction('brew-a', 'same-action'));
    const second = fermentationReducer(first, FermentationActions.completeAction('brew-b', 'same-action'));
    expect(second.completingActionIds).toEqual(['brew-a/same-action', 'brew-b/same-action']);
  });
  it('does not optimistically skip actions and clears the pending marker on failure', () => {
    const skipping = fermentationReducer(initialFermentationState, FermentationActions.skipAction('b', 'a'));
    expect(skipping.skippingActionIds).toEqual(['b/a']); expect(skipping.byBrewId.b).toBeUndefined();
    const failed = fermentationReducer(skipping, FermentationActions.skipActionFailure('b', 'a', 'HTTP 500'));
    expect(failed.skippingActionIds).toEqual([]); expect(failed.skipActionErrors['b/a']).toBe('HTTP 500');
  });
  it('updates the skipped action while keeping measurement and device references stable', () => {
    const pending = {actionId: 'a', status: 'PENDING' as const, sourceType: 'DRY_HOP'};
    const details = {measurements: [], devices: [], actions: [pending]};
    const loaded = fermentationReducer(initialFermentationState, FermentationActions.loadSuccess('b', details));
    const requesting = fermentationReducer(loaded, FermentationActions.skipAction('b', 'a'));
    const canonical = {...pending, status: 'SKIPPED' as const, skippedAt: '2026-09-13T10:00:00Z'};
    const skipped = fermentationReducer(requesting, FermentationActions.skipActionSuccess('b', canonical));
    expect(skipped.skippingActionIds).toEqual([]);
    expect(skipped.byBrewId.b.actions).toEqual([canonical]);
    expect(skipped.byBrewId.b.measurements).toBe(details.measurements);
    expect(skipped.byBrewId.b.devices).toBe(details.devices);
  });
  it('keeps runtime actions isolated by concrete FinishedBeer.id even for the same recipe action', () => {
    const action = {actionId: 'recipe-action-1', status: 'PENDING'} as any;
    const brewA = {measurements: [], devices: [], actions: [{...action, status: 'COMPLETED'}]};
    const brewB = {measurements: [], devices: [], actions: [action]};
    const afterA = fermentationReducer(initialFermentationState, FermentationActions.loadSuccess('brew-a', brewA));
    const afterB = fermentationReducer(afterA, FermentationActions.loadSuccess('brew-b', brewB));
    expect(afterB.byBrewId['brew-a'].actions[0].status).toBe('COMPLETED');
    expect(afterB.byBrewId['brew-b'].actions[0].status).toBe('PENDING');
  });
  it('keeps warning refreshes scoped and ignores stale pending actions after completion', () => {
    const action = {actionId: 'a', sourceType: 'DRY_HOP', status: 'PENDING' as const, warningActive: false};
    const details = {measurements: [], devices: [], actions: [action]};
    const loadedA = fermentationReducer(initialFermentationState, FermentationActions.loadSuccess('brew-a', details));
    const loaded = fermentationReducer(loadedA, FermentationActions.loadSuccess('brew-b', details));
    const warned = {...action, warningActive: true};
    const refreshed = fermentationReducer(loaded, FermentationActions.refreshActionsSuccess('brew-a', [warned]));
    expect(refreshed.byBrewId['brew-b']).toBe(details);
    expect(refreshed.byBrewId['brew-a'].measurements).toBe(details.measurements);
    expect(refreshed.byBrewId['brew-a'].devices).toBe(details.devices);
    expect(refreshed.byBrewId['brew-a'].actions).toEqual([warned]);
    expect(fermentationReducer(refreshed, FermentationActions.refreshActionsSuccess('brew-a', [{...warned}]))).toBe(refreshed);

    const completed = fermentationReducer(refreshed, FermentationActions.completeActionSuccess('brew-a', {...action, status: 'COMPLETED'}));
    expect(fermentationReducer(completed, FermentationActions.refreshActionsSuccess('brew-a', [warned]))).toBe(completed);
  });
  it('replaces the backend due projection after Plato reload without completing the action', () => {
    const details = (due: boolean) => ({measurements: [], devices: [], actions: [{actionId: 'plato-action', sourceType: 'ADDITIONAL_INGREDIENT', status: 'PENDING' as const, due, triggerType: 'PLATO_THRESHOLD' as any, triggerValue: 5}]});
    const before = fermentationReducer(initialFermentationState, FermentationActions.loadSuccess('brew-a', details(false)));
    const after = fermentationReducer(before, FermentationActions.loadSuccess('brew-a', details(true)));
    expect(before.byBrewId['brew-a'].actions[0]).toMatchObject({status: 'PENDING', due: false});
    expect(after.byBrewId['brew-a'].actions[0]).toMatchObject({status: 'PENDING', due: true});
  });
  it('defaults bubble activity to 24 h and ignores stale range responses', () => {
    const loading = fermentationReducer(initialFermentationState, FermentationActions.loadBubbleActivity('b', '24h'));
    expect(loading.bubbleActivityByBrewId.b).toMatchObject({activity: [], loading: true, selectedRange: '24h'});
    const changed = fermentationReducer(loading, FermentationActions.loadBubbleActivity('b', '6h'));
    expect(fermentationReducer(changed, FermentationActions.loadBubbleActivitySuccess('b', '24h', []))).toBe(changed);
  });
  it('keeps unavailable guidance resources distinguishable from successfully loaded empty data', () => {
    const result = {
      recipe: {status: 'error' as const, error: 'HTTP 404'},
      plan: {status: 'loaded' as const, data: []},
      phases: {status: 'error' as const, error: 'HTTP 404'},
      journal: {status: 'loaded' as const, data: []},
    };
    const state = fermentationReducer(initialFermentationState, FermentationActions.loadGuidanceResult('brew-a', result));
    expect(state.guidanceByBrewId['brew-a'].recipe).toEqual({status: 'error', error: 'HTTP 404'});
    expect(state.guidanceByBrewId['brew-a'].recipe).not.toHaveProperty('data');
    expect(state.guidanceByBrewId['brew-a'].plan).toEqual({status: 'loaded', data: []});
  });
  it('adopts a canonical full plan only for the matching finished beer', () => {
    const requested = [{state: 'DIACETYL_REST' as const, targetTemperature: 18, plannedDurationDays: null, note: null}];
    const canonical = [{...requested[0], plannedDurationDays: 3}];
    const pending = fermentationReducer(initialFermentationState, FermentationActions.savePlan('brew-a', requested));
    const completed = fermentationReducer(pending, FermentationActions.savePlanSuccess('brew-a', canonical));
    expect(completed.guidancePendingIds).toEqual([]);
    expect(completed.guidanceByBrewId['brew-a'].plan.data).toBe(canonical);
    expect(completed.guidanceByBrewId['brew-b']).toBeUndefined();
  });
  it('updates only the selected historical run from canonical temperature and note responses', () => {
    const run = {id: 4, finishedBeerId: 'brew-a', state: 'DIACETYL_REST' as const, startedAt: '2026-12-08T10:00:00Z', endedAt: null, targetTemperature: 18, plannedDurationDays: 3, note: 'Alt', actualDurationSeconds: null, temperatureChanges: []};
    const loaded = fermentationReducer(initialFermentationState, FermentationActions.loadGuidanceResult('brew-a', {
      recipe: {status: 'loaded', data: {phases: []}}, plan: {status: 'loaded', data: []}, phases: {status: 'loaded', data: [run]}, journal: {status: 'loaded', data: []},
    }));
    const temperaturePending = fermentationReducer(loaded, FermentationActions.addTemperatureChange('brew-a', 4, 19));
    const changed = fermentationReducer(temperaturePending, FermentationActions.addTemperatureChangeSuccess('brew-a', 4, {changedAt: '2026-12-09T10:00:00Z', targetTemperature: 19}));
    const notePending = fermentationReducer(changed, FermentationActions.updatePhaseNote('brew-a', 4, null));
    const cleared = fermentationReducer(notePending, FermentationActions.updatePhaseNoteSuccess('brew-a', 4, null));
    expect(cleared.guidanceByBrewId['brew-a'].phases.data?.[0]).toMatchObject({note: null, temperatureChanges: [{changedAt: '2026-12-09T10:00:00Z', targetTemperature: 19}]});
  });
  it('sorts journal canonical responses newest first and remains independent from measurement state', () => {
    const loaded = fermentationReducer(initialFermentationState, FermentationActions.loadGuidanceResult('brew-a', {
      recipe: {status: 'loaded', data: {phases: []}}, plan: {status: 'loaded', data: []}, phases: {status: 'loaded', data: []},
      journal: {status: 'loaded', data: [{id: 1, finishedBeerId: 'brew-a', observedAt: '2026-12-08T10:00:00Z', note: 'Alt', phaseHistoryId: null, createdAt: '2026-12-08T10:00:00Z', updatedAt: '2026-12-08T10:00:00Z'}]},
    }));
    const pending = fermentationReducer(loaded, FermentationActions.createJournalEntry('brew-a', {observedAt: '2026-12-11T10:00:00Z', note: 'Neu', phaseHistoryId: null}));
    const completed = fermentationReducer(pending, FermentationActions.createJournalEntrySuccess('brew-a', {id: 2, finishedBeerId: 'brew-a', observedAt: '2026-12-11T10:00:00Z', note: 'Neu', phaseHistoryId: null, createdAt: '2026-12-11T10:00:00Z', updatedAt: '2026-12-11T10:00:00Z'}));
    expect(completed.guidanceByBrewId['brew-a'].journal.data?.map(entry => entry.id)).toEqual([2, 1]);
    expect(completed.byBrewId).toBe(loaded.byBrewId);
  });
  it('deduplicates replayed windows, preserves live windows during load and retains chart data on failure', () => {
    const prior = {deviceId: 'sensor', sequence: 1, bubbleCount: 0, windowSeconds: 60, averagePressureDeltaPa: 0, windowEndedAt: '2026-12-14T14:48:00Z'};
    const live = {...prior, sequence: 2, averagePressureDeltaPa: 0.1, windowEndedAt: '2026-12-14T14:49:00Z'};
    const loading = fermentationReducer(initialFermentationState, FermentationActions.loadBubbleActivity('b', '6h'));
    const receiving = fermentationReducer(loading, FermentationActions.bubbleActivityReceived('b', live));
    const loaded = fermentationReducer(receiving, FermentationActions.loadBubbleActivitySuccess('b', '6h', [prior]));
    expect(loaded.bubbleActivityByBrewId.b.activity).toEqual([prior, live]);
    expect(fermentationReducer(loaded, FermentationActions.bubbleActivityReceived('b', live))).toBe(loaded);
    const failed = fermentationReducer(loaded, FermentationActions.loadBubbleActivityFailure('b', '6h', 'HTTP 503'));
    expect(failed.bubbleActivityByBrewId.b).toMatchObject({activity: [prior, live], error: 'HTTP 503'});
  });
});
