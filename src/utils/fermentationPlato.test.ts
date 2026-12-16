import {eBrewState} from '../enums/eBrewState';
import {FermentationMeasurement} from '../model/Fermentation';
import {FinishedBrew} from '../model/FinishedBrew';
import {estimateAlcoholByVolume, finishedBrewAlcohol, originalWortAnchor, withMeasuredResidualExtract} from './fermentationPlato';

const start = '2026-09-01T10:00:00Z';
const end = Date.parse('2026-09-04T10:00:00Z');
const brew: FinishedBrew = {
  id: 'b', name: 'Sud', startDate: '2026-08-31', state: eBrewState.FINISHED, active: false,
  liters: 20, note: '', fermentationStartedAt: start, originalwort: 13, residual_extract: 0,
};
const reading = (id: string, measuredAt: string, plato?: number): FermentationMeasurement =>
  ({id, measuredAt, plato, finishedBeerId: brew.id, source: 'MANUAL'});

it('takes the actual original wort and fermentation start as the chart anchor', () => {
  expect(originalWortAnchor(brew.originalwort, Date.parse(start))).toEqual({timestamp: Date.parse(start), plato: 13});
  expect(originalWortAnchor(brew.originalwort, undefined)).toBeUndefined();
  expect(originalWortAnchor(brew.originalwort, NaN)).toBeUndefined();
});

it.each([null, undefined, 0, -12, Infinity, NaN, '12', 101])('treats %s as a missing or invalid original wort', value => {
  expect(originalWortAnchor(value, Date.parse(start))).toBeUndefined();
  expect(estimateAlcoholByVolume(value, 3)).toBeUndefined();
});

it('uses the latest valid observation time and largest persisted ID for a timestamp tie', () => {
  const latest = reading('20', '2026-09-03T08:00:00+02:00', 3);
  const history = [
    latest, reading('9', '2026-09-03T06:00:00Z', 4), reading('23', '2026-09-01T10:00:00Z', 13),
    reading('24', '2026-09-03T09:00:00Z', Infinity), reading('25', '2026-09-03T09:01:00Z', -10),
    reading('26', '2026-09-03T09:02:00Z'), reading('27', '2026-09-03T09:03:00Z', 15),
    reading('28', 'invalid', 6), reading('29', '2026-09-04T10:01:00Z', 2),
    {...reading('30', '2026-09-03T09:04:00Z', 2), finishedBeerId: 'other'},
    {...reading('31', '2026-09-02T10:00:00Z', 6), createdAt: '2026-09-03T09:05:00Z'},
  ].map(measurement => Object.freeze(measurement));
  const originalArchive = {schemaVersion: 2, measurements: [{temperature: 20}], groupedData: {old: []}, alcohol: 7};
  const result = withMeasuredResidualExtract({...brew, brewValues: JSON.stringify(originalArchive)}, history, end);
  expect(result.residual_extract).toBe(3);
  expect(JSON.parse(result.brewValues!)).toMatchObject(originalArchive);
  expect(finishedBrewAlcohol(result)).toEqual({
    originalWort: 13, residualExtract: 3, measurementId: latest.id, measuredAt: latest.measuredAt, alcoholByVolume: 5,
  });
});

it('does not use a time-coincident start value or a placeholder as the final extract', () => {
  expect(withMeasuredResidualExtract(brew, [reading('1', start, 13)], end)).toBe(brew);
  expect(finishedBrewAlcohol(brew)).toBeUndefined();
  expect(finishedBrewAlcohol({...brew, residual_extract: null})).toBeUndefined();
});

it('persists and estimates from a measured zero while preserving a manual alcohol field', () => {
  const zero = reading('3', '2026-09-03T10:00:00Z', 0);
  const result = withMeasuredResidualExtract({...brew, brewValues: '{"alcoholByVolume":11}'}, [zero], end);
  expect(JSON.parse(result.brewValues!)).toHaveProperty('alcoholByVolume', 11);
  expect(finishedBrewAlcohol(result)).toMatchObject({residualExtract: 0, alcoholByVolume: 6.5});
});

it('accepts a negative apparent extract when the inferred real extract stays non-negative', () => {
  expect(estimateAlcoholByVolume(13, -1)).toBe(7);
  expect(estimateAlcoholByVolume(13, -10)).toBeUndefined();
});

it('records actual residual extract even when there is no measured original wort', () => {
  const result = withMeasuredResidualExtract({...brew, originalwort: 0}, [reading('3', '2026-09-03T10:00:00Z', 3)], end);
  expect(result.residual_extract).toBe(3);
  expect(result.brewValues).toBeUndefined();
  expect(finishedBrewAlcohol(result)).toBeUndefined();
});

it('supports legacy records with valid stored values and preserves an unreadable brew archive', () => {
  const historical = {...brew, fermentationStartedAt: null, residual_extract: 3, brewValues: 'historical text'};
  expect(finishedBrewAlcohol(historical)).toEqual({originalWort: 13, residualExtract: 3, alcoholByVolume: 5});
  const updated = withMeasuredResidualExtract(historical, [reading('3', '2026-09-03T10:00:00Z', 4)], end);
  expect(updated.brewValues).toBe('historical text');
  expect(finishedBrewAlcohol(updated)?.alcoholByVolume).toBe(4.5);
});


it('can verify a legacy zero from history without changing an unreadable brew archive', () => {
  const history = [reading('3', '2026-09-03T10:00:00Z', 0)];
  const historical = {...brew, endDate: new Date(end).toISOString(), brewValues: 'historical text'};
  const completed = withMeasuredResidualExtract(historical, history, end);
  expect(completed.brewValues).toBe('historical text');
  expect(finishedBrewAlcohol(completed)).toBeUndefined();
  expect(finishedBrewAlcohol(completed, history)).toMatchObject({residualExtract: 0, alcoholByVolume: 6.5, measurementId: '3'});
});
