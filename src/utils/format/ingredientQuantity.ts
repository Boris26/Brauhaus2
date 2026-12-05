const GRAM_UNITS = new Set(['G', 'GRAM', 'GRAMS', 'GRAMM', 'GRAMME', 'GRAMMES']);

export const isGramUnit = (unit?: string): boolean =>
    GRAM_UNITS.has(unit?.trim().toUpperCase() ?? '');

export const roundIngredientQuantityForDisplay = (quantity: number, unit?: string): number => {
    if (!isGramUnit(unit) || !Number.isFinite(quantity)) return quantity;
    return Math.sign(quantity) * Math.floor(Math.abs(quantity) + 0.5);
};
