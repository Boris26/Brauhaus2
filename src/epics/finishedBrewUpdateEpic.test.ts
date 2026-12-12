import {Subject, firstValueFrom, of} from 'rxjs';
import {toArray} from 'rxjs/operators';
import {ApplicationActions, BeerActions} from '../actions/actions';
import {FermentationActions} from '../actions/fermentation.actions';
import {eBrewState} from '../enums/eBrewState';
import {FinishedBrew} from '../model/FinishedBrew';
import {FinishedBeerRepository} from '../repositorys/FinishedBeerRepository';
import {updateFinishedBeerEpic} from './beerEpics';

jest.mock('../repositorys/FinishedBeerRepository', () => ({FinishedBeerRepository: {updateFinishedBeer: jest.fn()}}));
const repository = FinishedBeerRepository as jest.Mocked<typeof FinishedBeerRepository>;
const brew = (id: string, note: string): FinishedBrew => ({id, name: id, startDate: '2026-08-27', liters: 10, originalwort: 12, residual_extract: 3, note, active: true, state: eBrewState.FERMENTATION});

describe('updateFinishedBeerEpic', () => {
  beforeEach(() => jest.clearAllMocks());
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
