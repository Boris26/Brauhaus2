import {isGramUnit, roundIngredientQuantityForDisplay} from './ingredientQuantity';

describe('roundIngredientQuantityForDisplay', () => {
    it.each([
        [3011.55, 'g', 3012],
        [5019.24, 'GRAMS', 5019],
        [100.38, 'Gramm', 100],
        [167.31, 'GRAMME', 167],
        [27.87, 'grammes', 28],
        [2.5, 'g', 3],
        [-2.5, 'g', -3],
    ])('rounds %p %p to %p for display', (quantity, unit, expected) => {
        expect(roundIngredientQuantityForDisplay(quantity, unit)).toBe(expected);
    });

    it.each(['l', 'ml', '°P', 'g/l', 'pieces'])('leaves non-gram unit %s unchanged', unit => {
        expect(roundIngredientQuantityForDisplay(12.345, unit)).toBe(12.345);
    });

    it('recognizes gram unit aliases without matching compound units', () => {
        expect(isGramUnit(' g ')).toBe(true);
        expect(isGramUnit('G/L')).toBe(false);
    });
});
