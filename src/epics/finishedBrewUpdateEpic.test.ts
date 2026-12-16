import {Subject, firstValueFrom, of} from 'rxjs';
import {toArray} from 'rxjs/operators';
import {ApplicationActions, BeerActions} from '../actions/actions';
import {FermentationActions} from '../actions/fermentation.actions';
import {eBrewState} from '../enums/eBrewState';
import {FinishedBrew} from '../model/FinishedBrew';
import {FinishedBeerRepository} from '../repositorys/FinishedBeerRepository';
import {FermentationRepository} from '../repositorys/FermentationRepository';
import {finishedBrewAlcohol} from '../utils/fermentationPlato';
import {updateFinishedBeerEpic} from './beerEpics';

jest.mock('../repositorys/FinishedBeerRepository', () => ({FinishedBeerRepository: {updateFinishedBeer: jest.fn()}}));
jest.mock('../repositorys/FermentationRepository', () => ({FermentationRepository: {getMeasurementsAfter: jest.fn()}}));
const measurements = jest.mocked(FermentationRepository.getMeasurementsAfter);
const repository = FinishedBeerRepository as jest.Mocked<typeof FinishedBeerRepository>;
const brew = (id: string, note: string): FinishedBrew => ({id, name: id, startDate: '2026-08-27', liters: 10, originalwort: 12, residual_extract: 3, note, active: true, state: eBrewState.FERMENTATION});

describe('updateFinishedBeerEpic', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    measurements.mockResolvedValue([]);
  });
  it('serializes updates per id while allowing different ids', () => {
    repository.updateFinishedBeer.mockReturnValue(new Promise(() => undefined));
    const action$ = new Subject<BeerActions.UpdateActiveBeer>();
    const subscription = updateFinishedBeerEpic(action$).subscribe();
    action$.next(BeerActions.updateActiveBeer(brew('A', 'first')));
    action$.next(BeerActions.updateActiveBeer(brew('A', 'stale')));
    action$.next(BeerActions.updateActiveBeer(brew('B', 'other')));
    expect(repository.updateFinishedBeer).toHaveBeenCalledTimes(2);
    expect(repository.updateFinishedBeer).toHaveBeenNthCalledWith(1, brew('A', 'first'));
    expect(repository.updateFinishedBeer).toHaveBeenNthCalledWith(2, brew('B', 'other'));
    subscription.unsubscribe();
  });

  it.each([
    [eBrewState.FERMENTATION, eBrewState.DIACETYL_REST, false],
    [eBrewState.DIACETYL_REST, eBrewState.COLD_CRASH, false],
    [eBrewState.COLD_CRASH, eBrewState.MATURATION, true],
    [eBrewState.MATURATION, eBrewState.FERMENTATION, true],
    [eBrewState.FERMENTATION, eBrewState.FINISHED, true],
  ])('updates %s to %s and refreshes devices only across the assignment boundary', async (from, to, refresh) => {
    const previous = {...brew('A', 'original'), state: from};
    const request = {...previous, state: to};
    const canonical = {...request, note: 'server'};
    const state$ = {value: {beerDataReducer: {finishedBrews: [previous]}, fermentationReducer: {byBrewId: {A: {}}}}} as any;
    repository.updateFinishedBeer.mockResolvedValue(canonical);
    const actions = await firstValueFrom<any[]>(updateFinishedBeerEpic(of(BeerActions.updateActiveBeer(request)), state$).pipe(toArray()));
    expect(actions[0]).toEqual(BeerActions.updateFinishedBrewSuccess(canonical, 'A'));
    expect(actions.slice(1)).toEqual(refresh ? [FermentationActions.refreshDevices(), FermentationActions.refreshActions('A')] : []);
  });

  it('saves original wort without sending state, so it adopts an automatic start that raced the edit', async () => {
    const waiting = {...brew('A', ''), originalwort: 0, state: eBrewState.WAITING_FOR_FERMENTATION};
    const request = {id: 'A', originalwort: 12.5};
    const canonical = {...waiting, ...request, state: eBrewState.FERMENTATION, fermentationStartedAt: '2026-09-01T10:00:00Z'};
    const state$ = {value: {beerDataReducer: {finishedBrews: [waiting]}, fermentationReducer: {byBrewId: {}}}} as any;
    repository.updateFinishedBeer.mockResolvedValue(canonical);
    const actions = await firstValueFrom<any[]>(updateFinishedBeerEpic(of(BeerActions.updateActiveBeer(request)), state$).pipe(toArray()));
    expect(repository.updateFinishedBeer.mock.calls).toEqual([[request]]);
    expect(actions).toEqual([BeerActions.updateFinishedBrewSuccess(canonical, 'A')]);
    expect(measurements).not.toHaveBeenCalled();
  });

  it('fetches complete canonical history and saves the measured basis with FINISHED', async () => {
    const previous = {...brew('A', ''), state: eBrewState.MATURATION, fermentationStartedAt: '2026-09-01T10:00:00Z'};
    const request = {...previous, state: eBrewState.FINISHED, active: false, endDate: '2026-09-05T10:00:00Z'};
    const measurement = {id: '23', measuredAt: '2026-09-03T10:00:00Z', finishedBeerId: 'A', plato: 2, source: 'MANUAL' as const};
    const state$ = {value: {beerDataReducer: {finishedBrews: [previous]}, fermentationReducer: {
      byBrewId: {A: {measurements: [{...measurement, plato: 6}]}}, savingMeasurementIds: [],
    }}} as any;
    measurements.mockResolvedValue([measurement]);
    repository.updateFinishedBeer.mockImplementation(async value => ({...previous, ...value}));

    const actions = await firstValueFrom<any[]>(updateFinishedBeerEpic(of(BeerActions.updateActiveBeer(request)), state$).pipe(toArray()));

    expect(measurements.mock.calls).toEqual([['A']]);
    const saved = repository.updateFinishedBeer.mock.calls[0][0];
    expect(saved).toMatchObject({state: eBrewState.FINISHED, active: false, originalwort: 12, residual_extract: 2});
    expect(finishedBrewAlcohol(actions[0].payload.beer)).toMatchObject({measurementId: '23', measuredAt: measurement.measuredAt, alcoholByVolume: 5});
    expect(actions[0]).toEqual(BeerActions.updateFinishedBrewSuccess({...previous, ...saved}, 'A'));
    expect(state$.value.fermentationReducer.byBrewId.A.measurements[0].plato).toBe(6);
  });

  it('leaves the lifecycle unchanged when the final measurement read fails', async () => {
    const previous = brew('A', '');
    const request = {...previous, state: eBrewState.FINISHED};
    const state$ = {value: {beerDataReducer: {finishedBrews: [previous]}, fermentationReducer: {savingMeasurementIds: []}}} as any;
    measurements.mockRejectedValue(new Error('503'));
    const actions = await firstValueFrom<any[]>(updateFinishedBeerEpic(of(BeerActions.updateActiveBeer(request)), state$).pipe(toArray()));
    expect(repository.updateFinishedBeer).not.toHaveBeenCalled();
    expect(actions[0]).toMatchObject({type: BeerActions.ActionTypes.UPDATE_FINISHED_BREW_FAILURE,
      payload: {message: expect.stringContaining('Gärungsmessungen')}});
  });

  it('starts a concrete phase with its parameters and refreshes the phase history after canonical success', async () => {
    const previous = brew('A', 'original');
    const request = {...previous, state: eBrewState.DIACETYL_REST};
    const parameters = {targetTemperature: 19.5, plannedDurationDays: 2.5, note: 'Neuer Durchlauf'};
    const canonical = {...request, note: 'server'};
    const state$ = {value: {beerDataReducer: {finishedBrews: [previous]}, fermentationReducer: {
      byBrewId: {A: {}}, guidanceByBrewId: {A: {}},
    }}} as any;
    repository.updateFinishedBeer.mockResolvedValue(canonical);

    const actions = await firstValueFrom<any[]>(updateFinishedBeerEpic(of(BeerActions.updateActiveBeer(request, parameters)), state$).pipe(toArray()));

    expect(repository.updateFinishedBeer).toHaveBeenCalledWith(request, parameters);
    expect(actions).toEqual([BeerActions.updateFinishedBrewSuccess(canonical, 'A'), FermentationActions.refreshPhases('A')]);
  });

  it('reports an API failure without emitting success or refreshing sensors', done => {
    repository.updateFinishedBeer.mockRejectedValue({response: {status: 409, data: {error: 'INVALID_FINISHED_BEER_TRANSITION'}}});
    const request = {...brew('A', 'original'), state: eBrewState.COLD_CRASH};
    updateFinishedBeerEpic(of(BeerActions.updateActiveBeer(request))).pipe(toArray()).subscribe((actions: any[]) => {
      expect(actions.map(action => action.type)).toEqual([BeerActions.ActionTypes.UPDATE_FINISHED_BREW_FAILURE, ApplicationActions.ActionTypes.OPEN_ERROR_DIALOG]);
      expect(actions[0].payload.message).toMatch(/nicht mehr zulässig/);
      done();
    });
  });

  it('rejects a response without a canonical status instead of adopting the requested state', done => {
    repository.updateFinishedBeer.mockResolvedValue({id: 'A'} as FinishedBrew);
    updateFinishedBeerEpic(of(BeerActions.updateActiveBeer(brew('A', 'original')))).pipe(toArray()).subscribe((actions: any[]) => {
      expect(actions[0].type).toBe(BeerActions.ActionTypes.UPDATE_FINISHED_BREW_FAILURE);
      expect(actions[0].payload.message).toMatch(/gültigen Sudstatus/);
      done();
    });
  });
});
