import {firstValueFrom, of, Subject} from 'rxjs';
import {toArray} from 'rxjs/operators';
import {FermentationActions, FermentationActionTypes} from '../actions/fermentation.actions';
import {FermentationRepository} from '../repositorys/FermentationRepository';
import {assignDeviceEpic, bubbleActivityBounds, completeFermentationActionEpic, createFermentationJournalEntryEpic, createMeasurementEpic, gatewayMessageAction, loadBubbleActivityEpic, loadFermentationGuidanceEpic, recoverMeasurementsEpic, refreshFermentationAfterGatewayDataEpic, refreshFermentationAfterGatewayStatusEpic, refreshFermentationActionsEpic, refreshFermentationDevicesEpic, requestTemperatureEpic, saveFermentationPlanEpic, skipFermentationActionEpic, unassignDeviceEpic, updateDeviceDisplayNameEpic} from './fermentationEpics';
import {ApplicationActions, BeerActions} from '../actions/actions';
import {beerDataReducer, initialBeerState} from '../reducers/beerReducer';

jest.mock('../repositorys/FermentationRepository', () => ({FermentationRepository: {
  createMeasurement: jest.fn(), requestTemperature: jest.fn(), completeAction: jest.fn(), skipAction: jest.fn(), assignDevice: jest.fn(), unassignDevice: jest.fn(), updateDeviceDisplayName: jest.fn(), getBubbleActivity: jest.fn(), getMeasurementsAfter: jest.fn(), getDevices: jest.fn(), getActions: jest.fn(),
  getRecipeGuidance: jest.fn(), getPlan: jest.fn(), getPhaseHistory: jest.fn(), getJournal: jest.fn(), replacePlan: jest.fn(), addTemperatureChange: jest.fn(), updatePhaseNote: jest.fn(), createJournalEntry: jest.fn(), updateJournalEntry: jest.fn(), deleteJournalEntry: jest.fn(),
}}));
const repository = FermentationRepository as jest.Mocked<typeof FermentationRepository>;

it('allows only one temperature request per sensor and returns the measurement without a reload', async () => {
  const measurement = {id: '1', finishedBeerId: 'brew', measuredAt: '2026-09-17T10:00:00Z', source: 'SENSOR' as const, beerTemperatureC: 18};
  let resolve!: (value: typeof measurement) => void;
  repository.requestTemperature.mockReset().mockReturnValue(new Promise(res => { resolve = res; }));
  const input = new Subject<any>();
  const output: any[] = [];
  const subscription = requestTemperatureEpic(input).subscribe((action: any) => output.push(action));
  input.next(FermentationActions.requestTemperature('brew', 'sensor'));
  input.next(FermentationActions.requestTemperature('brew', 'sensor'));
  expect(repository.requestTemperature).toHaveBeenCalledTimes(1);
  resolve(measurement);
  await Promise.resolve();
  expect(output).toEqual([FermentationActions.requestTemperatureSuccess('brew', 'sensor', measurement)]);
  subscription.unsubscribe();
});

it.each([
  ['BEER_NOT_FOUND', 'Das Bier wurde nicht gefunden.'],
  ['BEER_NOT_ASSIGNABLE', 'In dieser Gärphase ist keine Temperaturmessung möglich.'],
  ['DEVICE_UNASSIGNED', 'Diesem Bier ist kein Sensor zugeordnet.'],
  ['TEMPERATURE_REQUEST_UNSUPPORTED', 'Der Sensor unterstützt keine Temperaturmessung auf Anforderung.'],
  ['DEVICE_NOT_CONNECTED', 'Der Sensor ist nicht verbunden.'],
  ['REQUEST_ALREADY_PENDING', 'Eine Temperaturmessung läuft bereits.'],
  ['TEMPERATURE_REQUEST_TIMEOUT', 'Die Temperaturmessung hat zu lange gedauert.'],
  ['TEMPERATURE_MEASUREMENT_FAILED', 'Die Temperaturmessung am Sensor ist fehlgeschlagen.'],
  ['GATEWAY_UNAVAILABLE', 'Die Temperaturmessung konnte nicht angefordert werden. Bitte erneut versuchen.'],
])('reports temperature request error %s', async (code, message) => {
  repository.requestTemperature.mockRejectedValueOnce({isAxiosError: true, response: {data: {error: code}}});
  const action = await firstValueFrom(requestTemperatureEpic(of(FermentationActions.requestTemperature('brew', 'sensor'))));
  expect(action).toEqual(FermentationActions.requestTemperatureFailure('brew', 'sensor', message));
});

it('refreshes only the canonical device list and reports failures', done => {
  repository.getDevices.mockResolvedValueOnce([{deviceUid: 'sensor'}]).mockRejectedValueOnce(new Error('offline'));
  refreshFermentationDevicesEpic(of(FermentationActions.refreshDevices())).subscribe((action: any) => {
    expect(action).toEqual(FermentationActions.refreshDevicesSuccess([{deviceUid: 'sensor'}]));
    refreshFermentationDevicesEpic(of(FermentationActions.refreshDevices())).subscribe((failure: any) => {
      expect(failure.type).toBe(ApplicationActions.ActionTypes.OPEN_ERROR_DIALOG);
      done();
    });
  });
});

it('refreshes the affected brew actions and reports failures', done => {
  const actions = [{actionId: 'a', sourceType: 'DRY_HOP', status: 'PENDING' as const, due: true}];
  repository.getActions.mockResolvedValueOnce(actions).mockRejectedValueOnce(new Error('offline'));
  refreshFermentationActionsEpic(of(FermentationActions.refreshActions('brew-a')), gatewayState(['brew-a'])).subscribe((action: any) => {
    expect(repository.getActions).toHaveBeenCalledWith('brew-a');
    expect(action).toEqual(FermentationActions.refreshActionsSuccess('brew-a', actions));
    refreshFermentationActionsEpic(of(FermentationActions.refreshActions('brew-a')), gatewayState(['brew-a'])).subscribe((failure: any) => {
      expect(failure.type).toBe(ApplicationActions.ActionTypes.OPEN_ERROR_DIALOG);
      done();
    });
  });
});

const gatewayState = (loadedIds: string[] = [], bubbleRange?: '6h' | '24h' | '7d' | 'all') => ({value: {
  fermentationReducer: {
    loadingIds: [],
    byBrewId: Object.fromEntries(loadedIds.map(id => [id, {measurements: [], actions: [], devices: []}])),
    bubbleActivityByBrewId: bubbleRange ? {'brew-a': {activity: [], loading: false, selectedRange: bubbleRange}} : {},
  },
  applicationReducer: {},
  beerDataReducer: {finishedBrews: []},
}} as any);

it('maps gateway data invalidations to the dedicated Redux action', () => {
  expect(gatewayMessageAction({type: 'FERMENTATION_DATA_CHANGED', beerId: 'brew-a', change: 'STATE'}))
    .toEqual(FermentationActions.gatewayDataChanged('brew-a', 'STATE'));
});

it('maps sensor runtime directly without creating a REST invalidation', () => {
  const action = gatewayMessageAction({type: 'FERMENTATION_SENSOR_RUNTIME_CHANGED', deviceUid: 'sensor-a', measurementState: 'RUNNING', updatedAt: '2026-09-14T10:00:00Z'});
  expect(action).toEqual(FermentationActions.gatewaySensorRuntimeChanged('sensor-a', 'RUNNING', '2026-09-14T10:00:00Z'));
  expect(action.type).not.toBe(FermentationActionTypes.GATEWAY_DATA_CHANGED);
  expect(action.type).not.toBe(FermentationActionTypes.LOAD);
});

it('builds filtered server ranges while all remains unfiltered', () => {
  const now = new Date('2026-09-11T12:00:00.000Z');
  expect(bubbleActivityBounds('6h', now)).toEqual({from: '2026-09-11T06:00:00.000Z', to: now.toISOString()});
  expect(bubbleActivityBounds('24h', now)).toEqual({from: '2026-09-10T12:00:00.000Z', to: now.toISOString()});
  expect(bubbleActivityBounds('7d', now)).toEqual({from: '2026-09-04T12:00:00.000Z', to: now.toISOString()});
  expect(bubbleActivityBounds('all', now)).toEqual({});
});

it('loads all bubble activity without from/to', done => {
  repository.getBubbleActivity.mockResolvedValue([]);
  loadBubbleActivityEpic(of(FermentationActions.loadBubbleActivity('brew-a', 'all'))).subscribe((action: any) => {
    expect(repository.getBubbleActivity).toHaveBeenCalledWith('brew-a', undefined, undefined, undefined);
    expect(action).toEqual(FermentationActions.loadBubbleActivitySuccess('brew-a', 'all', []));
    done();
  });
});

it('appends the canonical manual measurement without reloading history', done => {
  repository.createMeasurement.mockResolvedValue({id: 'm2', finishedBeerId: 'brew-a', measuredAt: '2026-09-05T10:00:00Z', plato: 4.9, source: 'MANUAL'});
  createMeasurementEpic(of(FermentationActions.createMeasurement({finishedBeerId: 'brew-a', measuredAt: '2026-09-05T10:00:00Z', plato: 4.9}))).pipe(toArray()).subscribe((actions: any[]) => {
    expect(actions.map(action => action.type)).toEqual([FermentationActionTypes.CREATE_MEASUREMENT_SUCCESS]);
    expect(actions).not.toContainEqual(expect.objectContaining({type: FermentationActionTypes.COMPLETE_ACTION}));
    done();
  });
});

it.each([
  [403, {error: 'Origin is not allowed'}, {}, 'HTTP 403 · BeerDataStore hat die Browser-Origin abgelehnt.'],
  [403, null, {'x-braumeister-access-boundary': 'caddy-lan'}, 'HTTP 403 · Caddy hat die Verbindung aufgrund der LAN-Zugriffsregel abgelehnt.'],
  [409, {error: 'INVALID_TRANSITION', message: 'Measurement requires active fermentation'}, {}, 'HTTP 409 · Measurement requires active fermentation'],
])('uses HTTP %s response details for a manual measurement failure', async (status, data, headers, message) => {
  repository.createMeasurement.mockRejectedValueOnce({isAxiosError: true, response: {status, data, headers}, message: `Request failed with status code ${status}`});
  const action = FermentationActions.createMeasurement({finishedBeerId: 'brew-a', measuredAt: '2026-09-05T10:00:00Z', plato: 4.9});

  await expect(firstValueFrom(createMeasurementEpic(of(action)))).resolves.toEqual(
    FermentationActions.createMeasurementFailure('brew-a', message),
  );
});

it('adopts the canonical skipped action without reloading the aggregate', done => {
  repository.skipAction.mockResolvedValue({actionId: 'action-a', sourceType: 'DRY_HOP', status: 'SKIPPED'});
  skipFermentationActionEpic(of(FermentationActions.skipAction('brew-a', 'action-a'))).pipe(toArray()).subscribe((actions: any[]) => {
    expect(repository.skipAction).toHaveBeenCalledWith('brew-a', 'action-a');
    expect(actions.map(action => action.type)).toEqual([FermentationActionTypes.SKIP_ACTION_SUCCESS]);
    expect(actions[0].payload.action).toMatchObject({actionId: 'action-a', status: 'SKIPPED'});
    done();
  });
});

it('reloads backend completedAt and contactEndsAt after completion', done => {
  repository.completeAction.mockResolvedValue({actionId: 'action-a', status: 'COMPLETED', completedAt: '2026-09-05T10:00:00Z', contactEndsAt: '2026-09-08T10:00:00Z', sourceType: 'DRY_HOP'});
  completeFermentationActionEpic(of(FermentationActions.completeAction('brew-a', 'action-a'))).pipe(toArray()).subscribe((actions: any[]) => {
    expect(actions.map(action => action.type)).toEqual([FermentationActionTypes.COMPLETE_ACTION_SUCCESS]);
    expect(actions[0].payload.action).toMatchObject({actionId: 'action-a', status: 'COMPLETED', completedAt: '2026-09-05T10:00:00Z'});
    expect(repository.completeAction).toHaveBeenCalledWith('brew-a', 'action-a');
    done();
  });
});

it('assigns through the repository and reloads canonical backend state', done => {
  repository.assignDevice.mockResolvedValue({deviceUid: 'sensor', deviceName: 'Keller'});
  assignDeviceEpic(of(FermentationActions.assignDevice('sensor', 'brew-a'))).pipe(toArray()).subscribe((actions: any[]) => {
    expect(repository.assignDevice).toHaveBeenCalledWith('sensor', 'brew-a');
    expect(actions.map(action => action.type)).toEqual([FermentationActionTypes.ASSIGN_DEVICE_SUCCESS, FermentationActionTypes.LOAD]);
    done();
  });
});

it('unassigns through the repository and reloads canonical backend state', done => {
  repository.unassignDevice.mockResolvedValue(undefined);
  unassignDeviceEpic(of(FermentationActions.unassignDevice('sensor', 'brew-a'))).pipe(toArray()).subscribe((actions: any[]) => {
    expect(repository.unassignDevice).toHaveBeenCalledWith('sensor');
    expect(actions.map(action => action.type)).toEqual([FermentationActionTypes.UNASSIGN_DEVICE_SUCCESS, FermentationActionTypes.LOAD]);
    done();
  });
});

it('updates the display name and reloads the canonical beer aggregate', done => {
  repository.updateDeviceDisplayName.mockResolvedValue({deviceUid: 'sensor', deviceName: 'FERM-1', displayName: 'Garage'});
  updateDeviceDisplayNameEpic(of(FermentationActions.updateDeviceDisplayName('sensor', 'brew-a', 'Garage'))).pipe(toArray()).subscribe((actions: any[]) => {
    expect(repository.updateDeviceDisplayName).toHaveBeenCalledWith('sensor', 'Garage');
    expect(actions).toEqual([FermentationActions.updateDeviceDisplayNameSuccess('sensor', 'brew-a'), FermentationActions.load('brew-a')]);
    done();
  });
});

it('reports a friendly display-name failure without reloading', done => {
  repository.updateDeviceDisplayName.mockRejectedValueOnce(new Error('HTTP 500'));
  updateDeviceDisplayNameEpic(of(FermentationActions.updateDeviceDisplayName('sensor', 'brew-a', null))).pipe(toArray()).subscribe((actions: any[]) => {
    expect(actions).toEqual([FermentationActions.updateDeviceDisplayNameFailure('sensor', 'brew-a', 'Sensor-Alias konnte nicht gespeichert werden.')]);
    done();
  });
});

it('returns a scoped assignment failure action', done => {
  repository.assignDevice.mockRejectedValueOnce(new Error('HTTP 409'));
  assignDeviceEpic(of(FermentationActions.assignDevice('sensor', 'brew-a'))).subscribe((result: any) => {
    expect(result).toMatchObject({type: FermentationActionTypes.ASSIGN_DEVICE_FAILURE, payload: {deviceId: 'sensor', brewId: 'brew-a', error: 'HTTP 409'}});
    done();
  });
});

it('returns a scoped unassignment failure action', done => {
  repository.unassignDevice.mockRejectedValueOnce(new Error('HTTP 409'));
  unassignDeviceEpic(of(FermentationActions.unassignDevice('sensor', 'brew-a'))).subscribe((result: any) => {
    expect(result).toMatchObject({type: FermentationActionTypes.UNASSIGN_DEVICE_FAILURE, payload: {deviceId: 'sensor', brewId: 'brew-a', error: 'HTTP 409'}});
    done();
  });
});

it('does not reload history when gateway connectivity status changes', done => {
  refreshFermentationAfterGatewayStatusEpic(
    of(FermentationActions.gatewaySensorStatusChanged({deviceUid: 'sensor', status: 'ASSIGNED', beerId: 'brew-b', updatedAt: '2026-09-13T10:00:00Z'})),
    gatewayState(['brew-a', 'brew-b']),
  ).pipe(toArray()).subscribe((actions: any[]) => {
    expect(actions).toEqual([FermentationActions.refreshDevices()]);
    done();
  });
});

it('does not reload another fermentation aggregate for an unloaded assigned beer', done => {
  refreshFermentationAfterGatewayStatusEpic(
    of(FermentationActions.gatewaySensorStatusChanged({deviceUid: 'sensor', status: 'ASSIGNED', beerId: 'brew-b', updatedAt: '2026-09-13T10:00:00Z'})),
    gatewayState(['brew-a']),
  ).pipe(toArray()).subscribe((actions: any[]) => {
    expect(actions).toEqual([FermentationActions.refreshDevices()]);
    done();
  });
});

it('refreshes finished beers for STATE without reloading measurement history', done => {
  refreshFermentationAfterGatewayDataEpic(
    of(FermentationActions.viewOpened('brew-a'), FermentationActions.gatewayDataChanged('brew-a', 'STATE')),
    gatewayState(['brew-a']),
  ).pipe(toArray()).subscribe((actions: any[]) => {
    expect(actions).toEqual([BeerActions.getFinishedBeers(true), FermentationActions.refreshDevices()]);
    done();
  });
});

it('refreshes finished beers but not unrelated fermentation details for unloaded STATE events', done => {
  refreshFermentationAfterGatewayDataEpic(
    of(FermentationActions.viewOpened('brew-a'), FermentationActions.gatewayDataChanged('brew-b', 'STATE')),
    gatewayState(['brew-a']),
  ).pipe(toArray()).subscribe((actions: any[]) => {
    expect(actions).toEqual([BeerActions.getFinishedBeers(true), FermentationActions.refreshDevices()]);
    done();
  });
});

it('refreshes only the canonical actions of the brew named by a recipe-action invalidation', async () => {
  const state = gatewayState(['brew-a', 'brew-b']);
  const events = of(
    FermentationActions.viewOpened('brew-b'),
    gatewayMessageAction({type: 'FERMENTATION_DATA_CHANGED', beerId: 'brew-b', change: 'RECIPE_ACTIONS'}),
    FermentationActions.gatewayDataChanged('unloaded', 'RECIPE_ACTIONS'),
  );
  repository.getActions.mockClear().mockResolvedValueOnce([]);
  const refreshes = await firstValueFrom<ReturnType<typeof FermentationActions.refreshActions>[]>(
    refreshFermentationAfterGatewayDataEpic(events, state).pipe(toArray()),
  );
  expect(refreshes).toEqual([FermentationActions.refreshActions('brew-b', true)]);
  const result = await firstValueFrom(refreshFermentationActionsEpic(of(...refreshes), state));
  expect(result).toEqual(FermentationActions.refreshActionsSuccess('brew-b', []));
  expect(repository.getActions.mock.calls).toEqual([['brew-b']]);
});

it('refreshes only the visible actions on reconnect and marks cached offscreen actions for the next visit', async () => {
  const state = gatewayState(['brew-a', 'brew-b']);
  const snapshot = (actions: number) => gatewayMessageAction({type: 'FERMENTATION_GATEWAY_SNAPSHOT', sensors: [],
    recovery: {generation: 'gateway', revisions: {actions, state: 0, activity: 0, measurements: 0}}});
  const events = of(FermentationActions.viewOpened('brew-a'), snapshot(0), FermentationActions.gatewayConnectionChanged(false),
    FermentationActions.gatewayConnectionChanged(true), snapshot(1), snapshot(1), FermentationActions.viewOpened('brew-b'));
  expect(await firstValueFrom(refreshFermentationAfterGatewayDataEpic(events, state).pipe(toArray()))).toEqual([
    FermentationActions.refreshActions('brew-a', true), FermentationActions.refreshActions('brew-b', true),
  ]);
});

it('waits for the aggregate snapshot before refreshing actions invalidated during its load', async () => {
  const state = gatewayState();
  state.value.fermentationReducer.loadingIds = ['brew-a'];
  const events = new Subject<any>();
  repository.getActions.mockClear().mockResolvedValueOnce([]);
  const result = firstValueFrom(refreshFermentationActionsEpic(events, state));
  events.next(FermentationActions.refreshActions('brew-a', true));
  events.next(FermentationActions.loadSuccess('brew-b', {actions: [], measurements: [], devices: []}));
  expect(repository.getActions).not.toHaveBeenCalled();
  events.next(FermentationActions.loadSuccess('brew-a', {actions: [], measurements: [], devices: []}));
  expect(await result).toEqual(FermentationActions.refreshActionsSuccess('brew-a', []));
  expect(repository.getActions.mock.calls).toEqual([['brew-a']]);
});

it('translates legacy data invalidations into targeted recovery and selected-range reads', done => {
  const measurementActions: any[] = [];
  refreshFermentationAfterGatewayDataEpic(of(FermentationActions.viewOpened('brew-a'), FermentationActions.gatewayDataChanged('brew-a', 'MEASUREMENT')), gatewayState(['brew-a']))
    .subscribe((action: any) => measurementActions.push(action));
  refreshFermentationAfterGatewayDataEpic(of(FermentationActions.viewOpened('brew-a'), FermentationActions.gatewayDataChanged('brew-a', 'BUBBLE_ACTIVITY')), gatewayState(['brew-a'], '6h'))
    .pipe(toArray()).subscribe((actions: any[]) => {
      expect(measurementActions).toEqual([FermentationActions.recoverMeasurements('brew-a')]);
      expect(actions).toEqual([FermentationActions.loadBubbleActivity('brew-a', '6h', true)]);
      done();
    });
});

it('maps socket measurement payloads directly to incremental Redux updates', () => {
  const measurement = {id: 'm2', measuredAt: '2026-09-17T10:00:00Z', temperatureC: 18.4, source: 'SENSOR' as const};
  expect(gatewayMessageAction({type: 'FERMENTATION_MEASUREMENT_RECORDED', beerId: 'brew-a', measurement}))
    .toEqual(FermentationActions.measurementsReceived('brew-a', [{id: 'm2', finishedBeerId: 'brew-a', measuredAt: '2026-09-17T10:00:00Z', source: 'SENSOR', beerTemperatureC: 18.4}]));
});

it('adopts a legacy activity payload directly and retains gateway recovery metadata', () => {
  const activity = {deviceId: 'sensor-a', sequence: 4, bubbleCount: 1, windowSeconds: 60, windowEndedAt: '2026-09-17T10:00:00Z'};
  const recovery = {generation: 'gateway', revisions: {measurements: 0, activity: 1, state: 0, actions: 0}};
  expect(gatewayMessageAction({type: 'FERMENTATION_DATA_CHANGED', change: 'BUBBLE_ACTIVITY', beerId: 'brew-a', activity, recovery}))
    .toEqual({...FermentationActions.bubbleActivityReceived('brew-a', activity), meta: {gatewayRecovery: recovery}});
});

it('uses the incremental endpoint for recovery instead of full history', done => {
  repository.getMeasurementsAfter.mockResolvedValue([]);
  const state = gatewayState(['brew-a']);
  const cursor = {id: '1', createdAt: '2026-09-05T12:00:00Z'};
  state.value.fermentationReducer.measurementCursors = {'brew-a': cursor};
  recoverMeasurementsEpic(of(FermentationActions.recoverMeasurements('brew-a')), state).subscribe((action: any) => {
    expect(repository.getMeasurementsAfter).toHaveBeenCalledWith('brew-a', cursor);
    expect(action).toEqual(FermentationActions.recoverMeasurementsSuccess('brew-a', []));
    done();
  });
});

it('makes the canonical WAITING_FOR_FERMENTATION to FERMENTATION response visible without a reload', () => {
  const waiting = {id: 'brew-a', name: 'Test', state: 'WAITING_FOR_FERMENTATION'} as any;
  const fermenting = {...waiting, state: 'FERMENTATION'};
  const refreshing = beerDataReducer({...initialBeerState, finishedBrews: [waiting]}, BeerActions.getFinishedBeers(true));
  const refreshed = beerDataReducer(refreshing, BeerActions.getFinishedBeersSuccess([fermenting]));
  expect(refreshed.finishedBrews?.[0].state).toBe('FERMENTATION');
});

it('loads guidance resources independently so an older backend is not reported as empty success', async () => {
  repository.getRecipeGuidance.mockRejectedValueOnce({isAxiosError: true, message: '404', response: {status: 404, data: {error: 'NOT_FOUND'}}});
  repository.getPlan.mockResolvedValueOnce([]);
  repository.getPhaseHistory.mockRejectedValueOnce(new Error('HTTP 404'));
  repository.getJournal.mockResolvedValueOnce([]);

  const action: any = await firstValueFrom(loadFermentationGuidanceEpic(of(FermentationActions.loadGuidance('brew-a'))));

  expect(action.type).toBe(FermentationActionTypes.LOAD_GUIDANCE_RESULT);
  expect(action.payload.result).toEqual({
    recipe: {status: 'error', error: 'NOT_FOUND'},
    plan: {status: 'loaded', data: []},
    phases: {status: 'error', error: 'HTTP 404'},
    journal: {status: 'loaded', data: []},
  });
});

it('serializes plan writes per brew and emits the canonical backend array', async () => {
  const canonical = [{state: 'DIACETYL_REST' as const, targetTemperature: 18, plannedDurationDays: 3, note: null}];
  let resolve!: (value: typeof canonical) => void;
  repository.replacePlan.mockReset().mockReturnValue(new Promise(res => { resolve = res; }));
  const input = new Subject<any>(); const output: any[] = [];
  const subscription = saveFermentationPlanEpic(input).subscribe((action: any) => output.push(action));
  input.next(FermentationActions.savePlan('brew-a', canonical));
  input.next(FermentationActions.savePlan('brew-a', []));
  expect(repository.replacePlan).toHaveBeenCalledTimes(1);
  resolve(canonical); await Promise.resolve();
  expect(output).toEqual([FermentationActions.savePlanSuccess('brew-a', canonical)]);
  subscription.unsubscribe();
});

it('surfaces a structured lifecycle conflict for a journal write', async () => {
  repository.createJournalEntry.mockRejectedValueOnce({isAxiosError: true, message: 'Request failed', response: {status: 409, data: {error: {code: 'LIFECYCLE_CONFLICT', message: 'Der Sud wurde zwischenzeitlich geändert.'}}}});
  const entry = {observedAt: '2026-12-11T18:30:00+01:00', note: 'Kontrolle', phaseHistoryId: null};
  const action: any = await firstValueFrom(createFermentationJournalEntryEpic(of(FermentationActions.createJournalEntry('brew-a', entry))));
  expect(action).toEqual(FermentationActions.createJournalEntryFailure('brew-a', 'Der Sud wurde zwischenzeitlich geändert.'));
});

it('reads the final selected interval for completed brews and preserves the REST cursor without an upper cutoff', async () => {
  const now = new Date('2026-12-14T12:00:00Z');
  const brew: any = {id: 'brew-a', state: 'FINISHED', fermentationStartedAt: '2026-09-01T10:00:00Z', endDate: '2026-09-11T12:00:00Z'};
  expect(bubbleActivityBounds('6h', now, brew)).toEqual({from: '2026-09-11T06:00:00.000Z', to: '2026-09-11T12:00:00.000Z'});
  expect(bubbleActivityBounds('6h', now, {...brew, fermentationStartedAt: '2026-09-11T11:50:00Z'}).from).toBe('2026-09-11T11:50:00.000Z');
  const read = jest.spyOn(FermentationRepository, 'getBubbleActivity').mockResolvedValue([]);
  const state$: any = {value: {beerDataReducer: {finishedBrews: [brew]}, fermentationReducer: {bubbleActivityByBrewId: {'brew-a': {loadedRange: '6h', cursor: '123'}}}}};
  await new Promise<void>(resolve => loadBubbleActivityEpic(of(FermentationActions.loadBubbleActivity('brew-a', '6h', true)), state$).subscribe({complete: resolve}));
  expect(read).toHaveBeenCalledWith('brew-a', '2026-09-11T06:00:00.000Z', undefined, '123');
  read.mockRestore();
});
