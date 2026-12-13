export enum eBrewState {
    WAITING_FOR_FERMENTATION = 'WAITING_FOR_FERMENTATION',
    FERMENTATION = 'FERMENTATION',
    DIACETYL_REST = 'DIACETYL_REST',
    COLD_CRASH = 'COLD_CRASH',
    MATURATION = 'MATURATION',
    FINISHED = 'FINISHED',
}

export const BrewStateGerman: Record<eBrewState, string> = {
    [eBrewState.WAITING_FOR_FERMENTATION]: 'Wartet auf Gärstart',
    [eBrewState.FERMENTATION]: 'Gärung',
    [eBrewState.DIACETYL_REST]: 'Diacetylrast',
    [eBrewState.COLD_CRASH]: 'Cold Crash',
    [eBrewState.MATURATION]: 'Reifung',
    [eBrewState.FINISHED]: 'Fertig',
};

/** UI affordances only. BeerDataStore remains authoritative for validation. */
export const FermentationPhases: readonly eBrewState[] = [
    eBrewState.FERMENTATION, eBrewState.DIACETYL_REST, eBrewState.COLD_CRASH, eBrewState.MATURATION,
];

export const isActiveFermentation = (state: unknown): boolean =>
    state === eBrewState.FERMENTATION || state === eBrewState.DIACETYL_REST || state === eBrewState.COLD_CRASH;

export const isActiveBrewState = (state: unknown): boolean =>
    state === eBrewState.WAITING_FOR_FERMENTATION || isActiveFermentation(state) || state === eBrewState.MATURATION;

export const BrewStateTransitions: Readonly<Record<eBrewState, readonly eBrewState[]>> = {
    [eBrewState.WAITING_FOR_FERMENTATION]: [],
    [eBrewState.FERMENTATION]: [...FermentationPhases.filter(state => state !== eBrewState.FERMENTATION), eBrewState.FINISHED],
    [eBrewState.DIACETYL_REST]: [...FermentationPhases.filter(state => state !== eBrewState.DIACETYL_REST), eBrewState.FINISHED],
    [eBrewState.COLD_CRASH]: [...FermentationPhases.filter(state => state !== eBrewState.COLD_CRASH), eBrewState.FINISHED],
    [eBrewState.MATURATION]: [...FermentationPhases.filter(state => state !== eBrewState.MATURATION), eBrewState.FINISHED],
    [eBrewState.FINISHED]: [],
};

export const brewStateLabel = (state: unknown): string =>
    typeof state === 'string' && Object.prototype.hasOwnProperty.call(BrewStateGerman, state)
        ? BrewStateGerman[state as eBrewState]
        : `Unbekannter Status (${String(state || '–')})`;
