import {mapFermentationAction} from './Fermentation';

describe('mapFermentationAction', () => {
  it('maps only the current warning flag and supports legacy responses', () => {
    const legacy = {actionId: 'a', sourceType: 'DRY_HOP', status: 'PENDING' as const, warnedAt: '2026-09-10T12:00:00Z'};
    expect(mapFermentationAction(legacy).warningActive).toBeUndefined();
    expect(mapFermentationAction({...legacy, warningActive: false}).warningActive).toBe(false);
    expect(mapFermentationAction({...legacy, warningActive: true}).warningActive).toBe(true);
  });

  it('normalizes BeerDataStore DUE to an actionable pending UI state', () => {
    const action = mapFermentationAction({
      actionId: 'action-1',
      sourceType: 'ADDITIONAL_INGREDIENT',
      name: 'Plato-gesteuerte Fermentationszutat',
      status: 'DUE',
      due: true,
    });

    expect(action.status).toBe('PENDING');
    expect(action.due).toBe(true);
  });

  it('keeps completed and skipped states unchanged', () => {
    expect(mapFermentationAction({actionId: 'completed', sourceType: 'DRY_HOP', status: 'COMPLETED'}).status).toBe('COMPLETED');
    expect(mapFermentationAction({actionId: 'skipped', sourceType: 'DRY_HOP', status: 'SKIPPED'}).status).toBe('SKIPPED');
  });
});
