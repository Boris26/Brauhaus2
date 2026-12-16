import {eBrewState} from '../enums/eBrewState';
import {FermentationPhaseHistory, FermentationPlanEntry, FermentationRecipe} from '../model/Fermentation';
import {deriveFermentationPhaseCards, durationDaysLabel, durationSecondsLabel, localDateAndTimeToOffsetIso} from './fermentationGuidance';

const run = (overrides: Partial<FermentationPhaseHistory> = {}): FermentationPhaseHistory => ({
  id: 1, finishedBeerId: 'brew-1', state: 'FERMENTATION', startedAt: '2026-12-01T10:00:00Z', endedAt: '2026-12-09T10:00:00Z',
  targetTemperature: 12, plannedDurationDays: 10, note: null, actualDurationSeconds: 8 * 86400, temperatureChanges: [], ...overrides,
});

const recipe: FermentationRecipe = {phases: [
  {state: 'FERMENTATION', targetTemperature: 12, plannedDurationDays: 10},
  {state: 'DIACETYL_REST', targetTemperature: 18, plannedDurationDays: 3},
]};
const plan: FermentationPlanEntry[] = [
  {state: 'FERMENTATION', targetTemperature: 12, plannedDurationDays: 10},
  {state: 'DIACETYL_REST', targetTemperature: 19, plannedDurationDays: 4},
  {state: 'MATURATION', targetTemperature: 4, plannedDurationDays: 28},
];

describe('fermentation guidance phase projection', () => {
  it('distinguishes completed, active, and planned phases without adding duplicate arrows', () => {
    const history = [run(), run({id: 2, state: 'DIACETYL_REST', startedAt: '2026-12-09T10:00:00Z', endedAt: null, actualDurationSeconds: null, targetTemperature: 18})];
    const cards = deriveFermentationPhaseCards(eBrewState.DIACETYL_REST, recipe, plan, history, Date.parse('2026-12-11T10:00:00Z'));
    expect(cards.map(card => [card.state, card.status])).toEqual([
      ['FERMENTATION', 'completed'], ['DIACETYL_REST', 'active'], ['MATURATION', 'planned'],
    ]);
    expect(cards.find(card => card.state === 'DIACETYL_REST')).toMatchObject({targetTemperature: 18, actualDurationSeconds: 2 * 86400});
  });

  it('aggregates repeated runs and uses the latest recorded target', () => {
    const history = [run(), run({id: 3, startedAt: '2026-12-12T10:00:00Z', endedAt: '2026-12-13T10:00:00Z', actualDurationSeconds: 86400, targetTemperature: 13, temperatureChanges: [{targetTemperature: 14, changedAt: '2026-12-12T16:00:00Z'}]})];
    const card = deriveFermentationPhaseCards(eBrewState.MATURATION, recipe, plan, history)[0];
    expect(card.runs).toHaveLength(2);
    expect(card.actualDurationSeconds).toBe(9 * 86400);
    expect(card.targetTemperature).toBe(14);
  });

  it('marks a planned phase skipped only after terminal completion and a known recipe basis', () => {
    expect(deriveFermentationPhaseCards(eBrewState.FINISHED, recipe, plan, [run()]).find(card => card.state === 'DIACETYL_REST')?.status).toBe('skipped');
    expect(deriveFermentationPhaseCards(eBrewState.FINISHED, {phases: null}, plan, [run()]).find(card => card.state === 'DIACETYL_REST')?.status).toBe('planned');
  });

  it('does not coerce incomplete historic duration values to zero', () => {
    const card = deriveFermentationPhaseCards(eBrewState.MATURATION, recipe, plan, [run({actualDurationSeconds: null})])[0];
    expect(card.actualDurationSeconds).toBeUndefined();
    expect(card.actualDurationComplete).toBe(false);
  });
});

describe('journal timestamp', () => {
  it('serializes a selected local wall-clock value with an explicit UTC offset', () => {
    expect(localDateAndTimeToOffsetIso('2026-12-11', '19:30')).toMatch(/^2026-12-11T19:30:00(?:Z|[+-]\d{2}:\d{2})$/);
  });
});

describe('phase duration formatting', () => {
  it('uses the singular day label for a one-day plan', () => {
    expect(durationDaysLabel(1)).toBe('1 Tag');
    expect(durationDaysLabel(-1)).toBe('-1 Tag');
    expect(durationDaysLabel(2)).toBe('2 Tage');
  });

  it.each([
    [42.9 * 60, '42 Minuten'],
    [3_599, '59 Minuten'],
    [3_600, '01:00 h'],
    [4_500, '01:15 h'],
    [86_400, '1 Tag, 00:00 h'],
    [90_000, '1 Tag, 01:00 h'],
    [180_000, '2 Tage, 02:00 h'],
    [60, '1 Minute'],
    [30, '0 Minuten'],
    [NaN, 'Unbekannt'],
    [-1, 'Unbekannt'],
    [null, 'Unbekannt'],
  ])('formats %s seconds as %s', (seconds, expected) => {
    expect(durationSecondsLabel(seconds)).toBe(expected);
  });
});
