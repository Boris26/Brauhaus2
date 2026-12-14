import {BubbleActivity, FermentationMeasurement, FermentationMeasurementCursor} from '../model/Fermentation';

/** PostgreSQL bigint identifiers must never be compared through Number. */
export const comparePersistenceIds = (left: string, right: string): number =>
  left.length - right.length || left.localeCompare(right);

export const mergeMeasurements = (current: FermentationMeasurement[], incoming: FermentationMeasurement[]) => {
  const known = new Set(current.map(value => value.id));
  const added = incoming.filter(value => {
    if (known.has(value.id)) return false;
    known.add(value.id); return true;
  });
  return added.length ? [...current, ...added].sort((a, b) => Date.parse(a.measuredAt) - Date.parse(b.measuredAt)) : current;
};

export const mergeBubbleActivity = (current: BubbleActivity[], incoming: BubbleActivity[]) => {
  const key = (value: BubbleActivity) => `${value.deviceId}/${value.sequence}`;
  const known = new Map(current.map(value => [key(value), value]));
  let changed = false;
  incoming.forEach(value => {
    const previous = known.get(key(value));
    if (!previous || (!previous.id && value.id)) {
      known.set(key(value), value); changed = true;
    }
  });
  return changed ? Array.from(known.values()).sort((a, b) => Date.parse(a.windowEndedAt) - Date.parse(b.windowEndedAt)) : current;
};

/** Only call with a completed REST response in server persistence order, never a live list. */
export const confirmedMeasurementCursor = (current: FermentationMeasurementCursor | undefined, response: FermentationMeasurement[]): FermentationMeasurementCursor | undefined => {
  const last = response.at(-1);
  if (!last?.createdAt || !Number.isFinite(Date.parse(last.createdAt)) || !/^[1-9]\d*$/.test(last.id)) return current;
  const next = {createdAt: last.createdAt, id: last.id};
  if (!current) return next;
  const delta = Date.parse(next.createdAt) - Date.parse(current.createdAt);
  // JS Date truncates PostgreSQL microseconds; compare the remaining precision too.
  const submillis = (value: string) => (value.match(/\.(\d+)(?:Z|[+-]\d{2}:\d{2})$/)?.[1] ?? '').padEnd(9, '0').slice(3, 9);
  const timeOrder = delta || submillis(next.createdAt).localeCompare(submillis(current.createdAt));
  return timeOrder > 0 || (timeOrder === 0 && comparePersistenceIds(next.id, current.id) > 0) ? next : current;
};

export const confirmedBubbleCursor = (current: string | undefined, response: BubbleActivity[]): string | undefined =>
  response.reduce((cursor, value) => value.id && /^[1-9]\d*$/.test(value.id)
    && (!cursor || comparePersistenceIds(value.id, cursor) > 0) ? value.id : cursor, current);
