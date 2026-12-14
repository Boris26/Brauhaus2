import {confirmedBubbleCursor, confirmedMeasurementCursor, mergeMeasurements} from './fermentationHistory';

const measurement = (id: string, createdAt: string) => ({id, createdAt, finishedBeerId: 'brew', measuredAt: '2026-01-01T00:00:00Z', source: 'SENSOR' as const});

it('preserves PostgreSQL microsecond ordering and decimal bigint IDs', () => {
  const current = {id: '9007199254740993', createdAt: '2026-12-14T12:00:00.123900Z'};
  expect(confirmedMeasurementCursor(current, [measurement('9007199254740994', '2026-12-14T12:00:00.123100Z')])).toBe(current);
  expect(confirmedMeasurementCursor(current, [measurement('9007199254740992', '2026-12-14T12:00:00.123901Z')])).toEqual({id: '9007199254740992', createdAt: '2026-12-14T12:00:00.123901Z'});
  const activity: any[] = [{id: '9007199254740993'}, {id: '9007199254740994'}];
  expect(confirmedBubbleCursor(undefined, activity)).toBe('9007199254740994');
});

it('deduplicates within one REST batch as well as against earlier live records', () => {
  const value = measurement('2', '2026-12-14T12:00:00Z');
  expect(mergeMeasurements([], [value, value])).toEqual([value]);
  const existing = [value];
  expect(mergeMeasurements(existing, [value])).toBe(existing);
});
