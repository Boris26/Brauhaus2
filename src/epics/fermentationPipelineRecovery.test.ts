import {firstValueFrom, of, Subject} from 'rxjs';
import {toArray} from 'rxjs/operators';
import {FermentationActions as A} from '../actions/fermentation.actions';
import {FermentationRepository as Repo} from '../repositorys/FermentationRepository';
import {fermentationReducer as reduce, initialFermentationState as initial} from '../reducers/fermentationReducer';
import {parseFermentationGatewayMessage as parse} from '../utils/FermentationGatewayWebSocketController';
import {gatewayMessageAction, loadBubbleActivityEpic, loadFermentationGuidanceEpic, recoverMeasurementsEpic, refreshFermentationAfterGatewayDataEpic} from './fermentationEpics';

jest.mock('../repositorys/FermentationRepository', () => ({FermentationRepository: {
  getMeasurementsAfter: jest.fn(), getBubbleActivity: jest.fn(), getRecipeGuidance: jest.fn(), getPlan: jest.fn(), getPhaseHistory: jest.fn(), getJournal: jest.fn(),
}}));
const repo = Repo as jest.Mocked<typeof Repo>;
const measurement = (id: string, measuredAt = '2026-12-14T12:00:00Z', createdAt = '2026-12-14T12:00:00.123456Z') => ({id, measuredAt, createdAt, finishedBeerId: 'brew', source: 'SENSOR' as const, beerTemperatureC: 20});
const bubble = (id: string, sequence = Number(id)) => ({id, deviceId: 'sensor', sequence, bubbleCount: 0, averagePressureDeltaPa: 0, windowSeconds: 60, windowEndedAt: '2026-12-14T12:00:00Z', startsNewSegment: true});
const details = (measurements = [] as ReturnType<typeof measurement>[]) => ({measurements, actions: [], devices: []});
const state = (reducer = initial) => ({value: {fermentationReducer: reducer}} as any);
const output = (observable: any): Promise<any[]> => firstValueFrom(observable.pipe(toArray()));
const flush = async () => { for (let index = 0; index < 8; index++) await Promise.resolve(); };

it('buffers a canonical live event during the initial REST snapshot, dedupes retries and keeps the REST cursor behind live', () => {
  let s = reduce(initial, A.load('brew'));
  const live = gatewayMessageAction(parse({type: 'FERMENTATION_MEASUREMENT_CREATED', beerId: 'brew', measurement: measurement('9')})!);
  s = reduce(s, live);
  s = reduce(s, live);
  s = reduce(s, A.loadSuccess('brew', details([measurement('1')])));
  expect(s.byBrewId.brew.measurements.map(value => value.id)).toEqual(['1', '9']);
  expect(s.measurementCursors?.brew).toEqual({id: '1', createdAt: '2026-12-14T12:00:00.123456Z'});
  expect(s.bufferedMeasurements?.brew).toBeUndefined();
  s = reduce(s, A.loadSuccess('brew', details([measurement('1')])));
  expect(s.byBrewId.brew.measurements.map(value => value.id)).toEqual(['1', '9']);
});

it('preserves a canonical activity event through a late empty REST result and dedupes replay', () => {
  let s = reduce(initial, A.loadBubbleActivity('brew', '6h'));
  const event = gatewayMessageAction(parse({type: 'FERMENTATION_BUBBLE_ACTIVITY_RECORDED', beerId: 'brew', activity: bubble('9007199254740993', 1)})!);
  s = reduce(s, event); s = reduce(s, event);
  s = reduce(s, A.loadBubbleActivitySuccess('brew', '6h', []));
  expect(s.bubbleActivityByBrewId.brew.activity).toEqual([bubble('9007199254740993', 1)]);
  expect(s.bubbleActivityByBrewId.brew.cursor).toBeUndefined();
});

it('uses one subscription barrier and never recovers offscreen histories in the background', async () => {
  const s = state(reduce(reduce(initial, A.loadSuccess('empty', details())), A.load('pending')));
  const controls = of(A.viewOpened('pending'), A.gatewayConnectionChanged(true));
  expect(await output(refreshFermentationAfterGatewayDataEpic(controls, s))).toEqual([]);
  const events = of(A.viewOpened('pending'), A.gatewaySnapshotReceived([]), A.gatewaySnapshotReceived([]));
  expect(await output(refreshFermentationAfterGatewayDataEpic(events, s))).toEqual([
    A.recoverMeasurements('pending'), A.refreshActions('pending', true),
  ]);
});

it('quiet modern snapshots do not repeat cold loads; a missed domain is recovered after reconnect', async () => {
  let cached = reduce(reduce(initial, A.load('brew')), A.loadBubbleActivity('brew', '6h'));
  cached = reduce(cached, A.loadGuidance('brew'));
  const snapshot = (activity: number) => gatewayMessageAction({type: 'FERMENTATION_GATEWAY_SNAPSHOT', sensors: [],
    recovery: {generation: 'gateway', revisions: {activity, state: 0, actions: 0, measurements: 0}}});
  const events = of(A.viewOpened('brew'), snapshot(0), snapshot(0), A.gatewayConnectionChanged(false),
    A.gatewayConnectionChanged(true), snapshot(1), snapshot(1));
  expect(await output(refreshFermentationAfterGatewayDataEpic(events, state(cached)))).toEqual([
    A.loadBubbleActivity('brew', '6h', true),
  ]);
});

it('retries failed activity recovery only after another reconnect or opening the view', async () => {
  const cached = reduce(initial, A.loadBubbleActivity('brew', '6h'));
  const snapshot = (activity: number) => gatewayMessageAction({type: 'FERMENTATION_GATEWAY_SNAPSHOT', sensors: [],
    recovery: {generation: 'gateway', revisions: {activity, state: 0, actions: 0, measurements: 0}}});
  const events = of(A.viewOpened('brew'), snapshot(1), A.loadBubbleActivityFailure('brew', '6h', 'offline'),
    snapshot(1), A.bubbleActivityReceived('brew', bubble('1')), A.gatewayConnectionChanged(false), snapshot(1));
  expect(await output(refreshFermentationAfterGatewayDataEpic(events, state(cached)))).toEqual([
    A.loadBubbleActivity('brew', '6h', true), A.loadBubbleActivity('brew', '6h', true),
  ]);
});

it('waits for the initial aggregate then uses its persisted cursor, not the later live record', async () => {
  const s = state(reduce(initial, A.load('brew')));
  const actions = new Subject<any>();
  const emitted: any[] = [];
  repo.getMeasurementsAfter.mockResolvedValue([]);
  const sub = recoverMeasurementsEpic(actions, s).subscribe((action: any) => emitted.push(action));
  actions.next(A.recoverMeasurements('brew'));
  expect(repo.getMeasurementsAfter).not.toHaveBeenCalled();
  s.value.fermentationReducer = reduce(s.value.fermentationReducer, A.measurementsReceived('brew', [measurement('9')]));
  const success = A.loadSuccess('brew', details([measurement('1')]));
  s.value.fermentationReducer = reduce(s.value.fermentationReducer, success);
  actions.next(success); await flush();
  expect(repo.getMeasurementsAfter).toHaveBeenCalledWith('brew', {id: '1', createdAt: measurement('1').createdAt});
  expect(emitted).toEqual([A.recoverMeasurementsSuccess('brew', [])]);
  sub.unsubscribe();
});

it('performs an initial recovery read for a previously empty history and exposes failures', async () => {
  const s = state(reduce(initial, A.loadSuccess('brew', details())));
  repo.getMeasurementsAfter.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([measurement('1')]);
  const [failed] = await output(recoverMeasurementsEpic(of(A.recoverMeasurements('brew')), s));
  s.value.fermentationReducer = reduce(s.value.fermentationReducer, failed);
  expect(s.value.fermentationReducer.recoveryByBrewId.brew).toEqual({loading: false, error: 'offline'});
  const [retried] = await output(recoverMeasurementsEpic(of(A.recoverMeasurements('brew')), s));
  expect(repo.getMeasurementsAfter).toHaveBeenLastCalledWith('brew', undefined);
  s.value.fermentationReducer = reduce(s.value.fermentationReducer, retried);
  expect(s.value.fermentationReducer.byBrewId.brew.measurements).toHaveLength(1);
  expect(s.value.fermentationReducer.recoveryByBrewId.brew.error).toBeUndefined();
});

it('falls back visibly after a rejected cursor without clearing existing live data', async () => {
  const s = state(reduce(initial, A.loadSuccess('brew', details([measurement('1')]))));
  repo.getMeasurementsAfter.mockRejectedValueOnce({isAxiosError: true, response: {status: 400}}).mockResolvedValueOnce([measurement('1'), measurement('2')]);
  const [result] = await output(recoverMeasurementsEpic(of(A.recoverMeasurements('brew')), s));
  expect(repo.getMeasurementsAfter.mock.calls.map(call => call[1])).toEqual([{id: '1', createdAt: measurement('1').createdAt}, undefined]);
  expect(result.payload.warning).toMatch(/vollständig abgeglichen/);
});

it('coalesces repeated legacy bubble invalidations into one in-flight request plus one trailing read', async () => {
  const s = state(reduce(initial, A.loadBubbleActivity('brew', '6h')));
  const actions = new Subject<any>();
  const resolvers: ((value: any[]) => void)[] = [];
  repo.getBubbleActivity.mockImplementation(() => new Promise(resolve => resolvers.push(resolve)));
  const results: any[] = [];
  const sub = loadBubbleActivityEpic(actions, s).subscribe((action: any) => { results.push(action); s.value.fermentationReducer = reduce(s.value.fermentationReducer, action); });
  const [reload] = await output(refreshFermentationAfterGatewayDataEpic(of(A.viewOpened('brew'), gatewayMessageAction(parse({type: 'FERMENTATION_DATA_CHANGED', beerId: 'brew', change: 'BUBBLE_ACTIVITY'})!)), s));
  for (let index = 0; index < 20; index++) actions.next(reload);
  expect(repo.getBubbleActivity).toHaveBeenCalledTimes(1);
  resolvers[0]([bubble('1')]); await flush();
  expect(repo.getBubbleActivity).toHaveBeenCalledTimes(2);
  expect(repo.getBubbleActivity.mock.calls[1][3]).toBe('1');
  resolvers[1]([bubble('2')]); await flush();
  expect(results).toHaveLength(2);
  sub.unsubscribe();
});

it('does not put an upper time bound on ID recovery, so future-dated lower IDs cannot be skipped', async () => {
  const s = state(reduce(reduce(initial, A.loadBubbleActivity('brew', '6h')), A.loadBubbleActivitySuccess('brew', '6h', [bubble('9')])));
  repo.getBubbleActivity.mockResolvedValueOnce([{...bubble('10'), windowEndedAt: '2099-01-01T00:00:00Z'}, bubble('11')]);
  const [result] = await output(loadBubbleActivityEpic(of(A.loadBubbleActivity('brew', '6h', true)), s));
  expect(repo.getBubbleActivity.mock.calls[0][2]).toBeUndefined();
  expect(repo.getBubbleActivity.mock.calls[0][3]).toBe('9');
  const reduced = reduce(s.value.fermentationReducer, result);
  expect(reduced.bubbleActivityByBrewId.brew.activity.some(value => value.id === '10')).toBe(true);
  expect(reduced.bubbleActivityByBrewId.brew.cursor).toBe('11');
});

it('retains cached activity on error and exposes an actionable error for an empty cache too', () => {
  let s = reduce(initial, A.loadBubbleActivity('brew', '6h'));
  s = reduce(s, A.loadBubbleActivityFailure('brew', '6h', 'offline'));
  expect(s.bubbleActivityByBrewId.brew.error).toBe('offline');
  s = reduce(s, A.bubbleActivityReceived('brew', bubble('1')));
  s = reduce(s, A.loadBubbleActivityFailure('brew', '6h', 'offline'));
  expect(s.bubbleActivityByBrewId.brew.activity).toHaveLength(1);
});

it('refreshes plan, target, phase and journal data for external STATE changes', async () => {
  const s = state();
  s.value.fermentationReducer = reduce(s.value.fermentationReducer, A.loadGuidance('brew'));
  const events = await output(refreshFermentationAfterGatewayDataEpic(of(A.viewOpened('brew'), A.gatewayDataChanged('brew', 'STATE')), s));
  expect(events).toEqual([A.loadGuidance('brew', true)]);
});

it('does not overwrite locally confirmed guidance with an older in-flight aggregate response', () => {
  const guidance: any = {recipe: {status: 'loaded', data: {phases: []}}, plan: {status: 'loaded', data: []}, phases: {status: 'loaded', data: []}, journal: {status: 'loaded', data: []}};
  let s = reduce(initial, A.loadGuidanceResult('brew', guidance));
  s = reduce(s, A.loadGuidance('brew'));
  const revisions = s.guidanceRevisions?.brew;
  const plan: any[] = [{state: 'FERMENTATION', targetTemperature: 19}];
  s = reduce(s, A.savePlanSuccess('brew', plan));
  s = reduce(s, A.loadGuidanceResult('brew', guidance, revisions));
  expect(s.guidanceByBrewId.brew.plan.data).toEqual(plan);
  expect(s.guidanceByBrewId.brew.phases.status).toBe('loaded');
});

it('does not duplicate a journal entry or target change already present in an external read', () => {
  const entry: any = {id: 42, finishedBeerId: 'brew', note: 'ok', observedAt: '2026-12-14T12:00:00Z'};
  const change = {changedAt: '2026-12-14T12:00:00Z', targetTemperature: 19};
  const guidance: any = {recipe: {status: 'loaded'}, plan: {status: 'loaded', data: []}, phases: {status: 'loaded', data: [{id: 1, temperatureChanges: [change]}]}, journal: {status: 'loaded', data: [entry]}};
  let s = reduce(initial, A.loadGuidanceResult('brew', guidance));
  s = reduce(s, A.createJournalEntrySuccess('brew', entry));
  s = reduce(s, A.addTemperatureChangeSuccess('brew', 1, change));
  expect(s.guidanceByBrewId.brew.journal.data).toHaveLength(1);
  expect(s.guidanceByBrewId.brew.phases.data?.[0].temperatureChanges).toHaveLength(1);
});

it('updates the REST capability cache from the actual gateway capability event', () => {
  let s = reduce(initial, A.loadSuccess('brew', {...details(), devices: [{deviceUid: 'sensor', capabilities: []}]}));
  s = reduce(s, gatewayMessageAction(parse({type: 'FERMENTATION_SENSOR_CAPABILITIES_CHANGED', deviceUid: 'sensor', capabilities: ['temperature_request'], updatedAt: '2026-12-14T12:00:00Z'})!));
  expect(s.byBrewId.brew.devices[0].capabilities).toEqual(['temperature_request']);
});

it('waits for an in-flight local guidance write before starting an external read', async () => {
  const s = state(reduce(initial, A.savePlan('brew', [])));
  const actions = new Subject<any>();
  repo.getRecipeGuidance.mockResolvedValue({phases: []}); repo.getPlan.mockResolvedValue([]); repo.getPhaseHistory.mockResolvedValue([]); repo.getJournal.mockResolvedValue([]);
  const sub = loadFermentationGuidanceEpic(actions, s).subscribe();
  actions.next(A.loadGuidance('brew'));
  expect(repo.getPlan).not.toHaveBeenCalled();
  const saved = A.savePlanSuccess('brew', []);
  s.value.fermentationReducer = reduce(s.value.fermentationReducer, saved);
  actions.next(saved); await flush();
  expect(repo.getPlan).toHaveBeenCalledTimes(1);
  sub.unsubscribe();
});
