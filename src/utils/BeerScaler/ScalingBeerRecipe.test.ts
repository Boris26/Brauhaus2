import {AdditionalIngredientPhase, Beer} from '../../model/Beer';
import {BeerRecipeScaler} from './ScalingBeerRecipe';

const recipe = (overrides: Partial<Beer> = {}): Beer => ({
    id: 'recipe-1', name: 'Test', type: 'Ale', color: '10', alcohol: 5,
    originalwort: 12, bitterness: 25, description: '', rating: 4,
    mashVolume: 20, spargeVolume: 10, cookingTime: 60, cookingTemperatur: 100,
    fermentation: [],
    malts: [{id: 'm1', quantity: 6000}],
    wortBoiling: {totalTime: 60, hops: [{id: 'h1', quantity: 60, usage: 'BOIL' as any}]},
    fermentationMaturation: {fermentationTemperature: 20, carbonation: 5, yeast: [{id: 'y1', quantity: 3}]},
    additionalIngredients: [{id: 'a1', quantity: 300, unit: 'g', phase: AdditionalIngredientPhase.BOIL}],
    ...overrides,
});

describe('BeerRecipeScaler', () => {
    it('uses the stored recipe volume and efficiency as independent references', () => {
        const scaled = BeerRecipeScaler.scale({
            beer: recipe({referenceVolume: 30, referenceBrewhouseEfficiency: 71}),
            volume: 60,
            brewhouseEfficiency: 80,
        });

        expect(scaled.malts[0].quantity).toBe(10650); // 6000 * (60 / 30) * (71 / 80)
        expect(scaled.wortBoiling.hops[0].quantity).toBe(120);
        expect(scaled.fermentationMaturation.yeast[0].quantity).toBe(6);
        expect(scaled.additionalIngredients?.[0].quantity).toBe(600);
        expect(scaled.plannedVolume).toBe(60);
        expect(scaled.plannedBrewhouseEfficiency).toBe(80);
    });

    it('immediately scales a 30 l / 72 % recipe to the 52 % equipment plan', () => {
        const original = recipe({referenceVolume: 30, referenceBrewhouseEfficiency: 72});
        const scaled = BeerRecipeScaler.scale({
            beer: original,
            volume: 30,
            brewhouseEfficiency: BeerRecipeScaler.DEFAULT_PLANNED_BREWHOUSE_EFFICIENCY,
        });

        expect(scaled.malts[0].quantity).toBeCloseTo(8307.692307692307, 10);
        expect(scaled.plannedVolume).toBe(30);
        expect(scaled.plannedBrewhouseEfficiency).toBe(52);
        expect(original.malts[0].quantity).toBe(6000);
        expect(original.referenceVolume).toBe(30);
        expect(original.referenceBrewhouseEfficiency).toBe(72);
    });

    it('restores exact ingredient quantities at recipe efficiency and additionally scales volume', () => {
        const original = recipe({referenceVolume: 30, referenceBrewhouseEfficiency: 72});
        const referencePlan = BeerRecipeScaler.scale({beer: original, volume: 30, brewhouseEfficiency: 72});
        const doublePlan = BeerRecipeScaler.scale({beer: original, volume: 60, brewhouseEfficiency: 72});

        expect(referencePlan.malts[0].quantity).toBe(6000);
        expect(referencePlan.wortBoiling.hops[0].quantity).toBe(60);
        expect(referencePlan.fermentationMaturation.yeast[0].quantity).toBe(3);
        expect(referencePlan.additionalIngredients?.[0].quantity).toBe(300);
        expect(doublePlan.malts[0].quantity).toBe(12000);
        expect(doublePlan.wortBoiling.hops[0].quantity).toBe(120);
    });

    it('keeps a compatible fallback only for legacy recipes without reference fields', () => {
        const scaled = BeerRecipeScaler.scale({beer: recipe(), volume: 20, brewhouseEfficiency: 52});
        expect(scaled.malts[0].quantity).toBe(12000);
        expect(BeerRecipeScaler.getReferenceVolume(recipe())).toBe(10);
    });

    it('uses legacy reference fallbacks while no recipe is loaded yet', () => {
        expect(BeerRecipeScaler.getReferenceVolume(undefined)).toBe(10);
        expect(BeerRecipeScaler.getReferenceEfficiency(undefined)).toBe(52);
    });

    it('keeps full precision for all scaled ingredient quantities', () => {
        const scaled = BeerRecipeScaler.scale({
            beer: recipe({
                referenceVolume: 10,
                referenceBrewhouseEfficiency: 52,
                malts: [{id: 'm1', quantity: 1505.775}],
                wortBoiling: {totalTime: 60, hops: [{id: 'h1', quantity: 2509.62, usage: 'BOIL' as any}]},
                fermentationMaturation: {
                    fermentationTemperature: 20,
                    carbonation: 5,
                    yeast: [{id: 'y1', quantity: 50.19}],
                },
                additionalIngredients: [{id: 'a1', quantity: 83.655, unit: 'g', phase: AdditionalIngredientPhase.BOIL}],
            }),
            volume: 20,
            brewhouseEfficiency: 52,
        });

        expect(scaled.malts[0].quantity).toBe(3011.55);
        expect(scaled.wortBoiling.hops[0].quantity).toBe(5019.24);
        expect(scaled.fermentationMaturation.yeast[0].quantity).toBe(100.38);
        expect(scaled.additionalIngredients?.[0].quantity).toBe(167.31);
    });
});
