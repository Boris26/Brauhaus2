import {BeerActions} from '../actions/actions';
import {Beer} from '../model/Beer';
import {RecipeImportFormat, RecipeImportResult} from '../model/RecipeImport';
import {beerDataReducer, initialBeerState} from './beerReducer';
import {FinishedBrew} from '../model/FinishedBrew';
import {eBrewState} from '../enums/eBrewState';

const result = (replayed: boolean): RecipeImportResult => ({
    resolutionRequired: false,
    recipe: {id: 'beer-1', name: replayed ? 'Replay' : 'Import'} as Beer,
    warnings: [],
    ingredientMappings: [],
    createdMasterData: [],
    replayed,
});

describe('beerDataReducer recipe import', () => {
    it('keeps a resolution-required analysis out of persisted recipe state', () => {
        const state = beerDataReducer(initialBeerState, BeerActions.addImportedBeer({resolutionRequired: true, ingredients: [{ingredientType: 'MALT', sourceName: 'Unknown', candidates: []}], warnings: [], ingredientMappings: [], createdMasterData: [], replayed: false}));
        expect(state.importResult?.resolutionRequired).toBe(true);
        expect(state.importedBeer).toBeUndefined();
        expect(state.beers).toBeUndefined();
    });

    it('keeps resolution visible during a mapped retry and clears it for a new source', () => {
        const resolution: RecipeImportResult = {resolutionRequired: true, ingredients: [{ingredientType: 'MALT', sourceName: 'Caramünch II', candidates: []}], warnings: [], ingredientMappings: [], createdMasterData: [], replayed: false};
        const resolvedState = beerDataReducer(initialBeerState, BeerActions.addImportedBeer(resolution));
        const retryState = beerDataReducer(resolvedState, BeerActions.importBeer({format: RecipeImportFormat.BRAUHAUS, recipe: {name: 'Original'}, idempotencyKey: 'same-key', ingredientMappings: [{ingredientType: 'MALT', sourceName: 'Caramünch II', ingredientId: 'm-2'}]}));
        expect(retryState.importResult).toBe(resolution);
        expect(retryState.isImportingBeer).toBe(true);

        const newSourceState = beerDataReducer(resolvedState, BeerActions.importBeer({format: RecipeImportFormat.BRAUHAUS, recipe: {name: 'Neu'}, idempotencyKey: 'new-key'}));
        expect(newSourceState.importResult).toBeUndefined();
    });
    it('stores result.recipe and keeps result metadata', () => {
        const state = beerDataReducer(initialBeerState, BeerActions.addImportedBeer(result(false)));
        expect(state.importedBeer?.id).toBe('beer-1');
        expect(state.importResult?.replayed).toBe(false);
        expect(state.beers).toHaveLength(1);
    });

    it('treats an idempotent replay as success without duplicating the beer', () => {
        const imported = beerDataReducer(initialBeerState, BeerActions.addImportedBeer(result(false)));
        const replayed = beerDataReducer(imported, BeerActions.addImportedBeer(result(true)));
        expect(replayed.beers).toHaveLength(1);
        expect(replayed.beers?.[0].name).toBe('Replay');
        expect(replayed.importResult?.replayed).toBe(true);
    });
});

describe('beerDataReducer finished brews', () => {
    const brew: FinishedBrew = {
        id: 'ABC', name: 'Testbier', startDate: '2026-08-27', liters: 20,
        originalwort: 12, residual_extract: 3, note: '', active: true,
        beer_id: 'recipe-1', state: eBrewState.FERMENTATION,
    };

    it('normalizes a null response to an undefined list', () => {
        const state = beerDataReducer(initialBeerState, BeerActions.getFinishedBeersSuccess(null));
        expect(state.finishedBrews).toBeUndefined();
    });

    it('adds the backend-generated record after create success', () => {
        const state = beerDataReducer({...initialBeerState, finishedBrews: []}, BeerActions.addFinishedBrewSuccess(brew));
        expect(state.finishedBrews).toEqual([brew]);
    });

    it('retains the exact create payload on failure and clears it only on success', () => {
        const {id, fermentationActions, ...payload} = brew;
        const pending = beerDataReducer(initialBeerState, BeerActions.addFinishedBrew(payload));
        expect(pending.isAddingFinishedBrew).toBe(true);
        expect(pending.pendingFinishedBrewPayload).toBe(payload);

        const failed = beerDataReducer(pending, BeerActions.addFinishedBrewFailure('HTTP 500'));
        expect(failed.isAddingFinishedBrew).toBe(false);
        expect(failed.addFinishedBrewError).toBe('HTTP 500');
        expect(failed.pendingFinishedBrewPayload).toBe(payload);

        const retrying = beerDataReducer(failed, BeerActions.addFinishedBrew(failed.pendingFinishedBrewPayload!));
        const succeeded = beerDataReducer(retrying, BeerActions.addFinishedBrewSuccess(brew));
        expect(succeeded.pendingFinishedBrewPayload).toBeUndefined();
        expect(succeeded.isAddingFinishedBrew).toBe(false);
    });

    it('replaces the existing id after update success', () => {
        const pending = beerDataReducer({...initialBeerState, finishedBrews: [brew]}, BeerActions.updateActiveBeer({...brew, state: eBrewState.MATURATION}));
        const state = beerDataReducer(pending, BeerActions.updateFinishedBrewSuccess({...brew, state: eBrewState.MATURATION}, 'ABC'));
        expect(state.finishedBrews).toHaveLength(1);
        expect(state.finishedBrews?.[0]).toMatchObject({id: 'ABC', state: eBrewState.MATURATION});
    });

    it('keeps the previous canonical status after a failed phase change', () => {
        const pending = beerDataReducer({...initialBeerState, finishedBrews: [brew]}, BeerActions.updateActiveBeer({...brew, state: eBrewState.COLD_CRASH}));
        expect(pending.finishedBrews).toEqual([brew]);
        const failed = beerDataReducer(pending, BeerActions.updateFinishedBrewFailure('ABC', 'HTTP 500'));
        expect(failed.finishedBrews).toEqual([brew]);
        expect(failed.finishedBrewUpdateErrors?.ABC).toBe('HTTP 500');
        expect(failed.savingFinishedBrewIds).toEqual([]);
    });

    it('does not append an update response with another id', () => {
        const pending = beerDataReducer({...initialBeerState, finishedBrews: [brew]}, BeerActions.updateActiveBeer(brew));
        const state = beerDataReducer(pending, BeerActions.updateFinishedBrewSuccess({...brew, id: 'NEW'}, 'ABC'));
        expect(state.finishedBrews).toEqual([brew]);
        expect(state.finishedBrewUpdateErrors?.ABC).toBeDefined();
    });

    it('stores the canonical fermentation-start response including its backend timestamp', () => {
        const waiting = {...brew, state: eBrewState.WAITING_FOR_FERMENTATION, fermentationStartedAt: null};
        const canonical = {...waiting, state: eBrewState.FERMENTATION, fermentationStartedAt: '2026-09-12T08:45:10+02:00', note: 'canonical'};
        const pending = beerDataReducer({...initialBeerState, finishedBrews: [waiting]}, BeerActions.startFermentation('ABC'));
        const state = beerDataReducer(pending, BeerActions.startFermentationSuccess(canonical, 'ABC'));

        expect(state.finishedBrews).toEqual([canonical]);
        expect(state.startingFermentationIds).toEqual([]);
    });

    it('keeps the waiting lifecycle state after fermentation-start failure', () => {
        const waiting = {...brew, state: eBrewState.WAITING_FOR_FERMENTATION, fermentationStartedAt: null};
        const pending = beerDataReducer({...initialBeerState, finishedBrews: [waiting]}, BeerActions.startFermentation('ABC'));
        const state = beerDataReducer(pending, BeerActions.startFermentationFailure('ABC', 'HTTP 500'));

        expect(state.finishedBrews).toEqual([waiting]);
        expect(state.startingFermentationIds).toEqual([]);
        expect(state.startFermentationErrors?.ABC).toBe('HTTP 500');
    });
});

describe('beerDataReducer loading failures', () => {
    it('clears recipe and finished-brew loading independently after errors', () => {
        const loadingBeers = beerDataReducer(initialBeerState, BeerActions.getBeers(true));
        expect(beerDataReducer(loadingBeers, BeerActions.getBeersFailure()).isFetchingBeers).toBe(false);
        const loadingBrews = beerDataReducer(initialBeerState, BeerActions.getFinishedBeers(true));
        expect(beerDataReducer(loadingBrews, BeerActions.getFinishedBeersFailure()).isFetchingFinishedBrews).toBe(false);
    });
});

it('tracks a finished-brew delete and releases it after failure', () => {
    const deleting = beerDataReducer(initialBeerState, BeerActions.deleteFinishedBeer('ABC'));
    expect(deleting.deletingFinishedBrewIds).toEqual(['ABC']);
    const failed = beerDataReducer(deleting, BeerActions.deleteFinishedBeerFailure('ABC', 'HTTP 500'));
    expect(failed.deletingFinishedBrewIds).toEqual([]);
    expect(failed.finishedBrewDeleteErrors?.ABC).toBe('HTTP 500');
});

it('replaces stale recipes when the server returns an empty list', () => {
    const stale = {...initialBeerState, beers: [{id: 'beer-1', name: 'stale'} as Beer], selectedBeer: {id: 'beer-1'} as Beer, isFetching: true, isFetchingBeers: true};
    const state = beerDataReducer(stale, BeerActions.getBeersSuccess([]));
    expect(state.beers).toEqual([]);
    expect(state.selectedBeer).toBeUndefined();
    expect(state.isFetchingBeers).toBe(false);
});
