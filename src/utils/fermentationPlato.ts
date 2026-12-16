import {eBrewState} from '../enums/eBrewState';
import {FermentationMeasurement} from '../model/Fermentation';
import {FinishedBrew} from '../model/FinishedBrew';
import {realExtractFromApparentPlato} from './Calculations/calculationsUtils';
import {comparePersistenceIds} from './fermentationHistory';

export const isOriginalWort = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 100;

// Alcohol can push apparent extract below zero. The corresponding real
// extract must still be plausible for this original wort.
const isResidualExtract = (value: unknown, originalWort = 100): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value <= originalWort
  && realExtractFromApparentPlato(originalWort, value) >= 0;

/** Existing finished-brew approximation using apparent extract in °P. */
export const estimateAlcoholByVolume = (originalWort: unknown, residualExtract: unknown): number | undefined =>
  isOriginalWort(originalWort) && isResidualExtract(residualExtract, originalWort)
    ? (originalWort - residualExtract) * 0.5 : undefined;

export interface OriginalWortAnchor {timestamp: number; plato: number;}

export const originalWortAnchor = (originalWort: unknown, startedAt?: number): OriginalWortAnchor | undefined =>
  isOriginalWort(originalWort) && startedAt !== undefined && Number.isFinite(startedAt)
    ? {timestamp: startedAt, plato: originalWort} : undefined;

interface FermentationAlcoholResult {
  originalWort: number;
  residualExtract: number;
  measurementId?: string;
  measuredAt?: string;
  alcoholByVolume: number;
}

const readBrewArchive = (value?: string): Record<string, unknown> | undefined => {
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch (_) {
    // Older, unreadable brew archives must be preserved verbatim.
  }
  return undefined;
};

const latestResidualMeasurement = (brew: FinishedBrew, measurements: FermentationMeasurement[], endedAt: number, startedAt?: number) => {
  const originalWort = brew.originalwort;
  const minimumTime = startedAt ?? Date.parse(brew.fermentationStartedAt ?? '');
  const originalWortLimit = isOriginalWort(originalWort) ? originalWort : undefined;
  let latest: {id: string; measuredAt: string; plato: number} | undefined;
  let latestAt = -Infinity;
  for (const measurement of measurements) {
    const timestamp = Date.parse(measurement.measuredAt);
    if (measurement.finishedBeerId !== brew.id || !isResidualExtract(measurement.plato, originalWortLimit) || !Number.isFinite(timestamp)
      || timestamp > endedAt || timestamp <= minimumTime) continue;
    if (!latest || timestamp > latestAt || (timestamp === latestAt && comparePersistenceIds(measurement.id, latest.id) > 0)) {
      latest = {id: measurement.id, measuredAt: measurement.measuredAt, plato: measurement.plato};
      latestAt = timestamp;
    }
  }
  return latest;
};

export const withMeasuredResidualExtract = (brew: FinishedBrew, measurements: FermentationMeasurement[], endedAt: number, startedAt?: number): FinishedBrew => {
  const latest = latestResidualMeasurement(brew, measurements, endedAt, startedAt);
  if (!latest) return brew;
  const originalWort = brew.originalwort;
  const archived = readBrewArchive(brew.brewValues);
  const alcoholByVolume = estimateAlcoholByVolume(originalWort, latest.plato);
  const result = isOriginalWort(originalWort) && alcoholByVolume !== undefined ? {
    originalWort,
    residualExtract: latest.plato,
    measurementId: latest.id,
    measuredAt: latest.measuredAt,
    alcoholByVolume,
  } : undefined;
  return {
    ...brew,
    residual_extract: latest.plato,
    ...(archived && result && !Object.prototype.hasOwnProperty.call(archived, 'fermentationResult')
      ? {brewValues: JSON.stringify({...archived, fermentationResult: result})} : {}),
  };
};

export const finishedBrewAlcohol = (brew: FinishedBrew, measurements?: FermentationMeasurement[], startedAt?: number): FermentationAlcoholResult | undefined => {
  if (brew.state !== eBrewState.FINISHED) return undefined;
  const archived = brew.brewValues?.includes('"fermentationResult"')
    ? readBrewArchive(brew.brewValues)?.fermentationResult as Partial<FermentationAlcoholResult> | undefined : undefined;
  if (archived && typeof archived.measurementId === 'string' && archived.measuredAt && Number.isFinite(Date.parse(archived.measuredAt))
    && isOriginalWort(archived.originalWort) && isResidualExtract(archived.residualExtract, archived.originalWort)
    && typeof archived.alcoholByVolume === 'number' && Number.isFinite(archived.alcoholByVolume) && archived.alcoholByVolume >= 0) {
    return archived as FermentationAlcoholResult;
  }
  const originalWort = brew.originalwort;
  const residualExtract = brew.residual_extract;
  if (!isOriginalWort(originalWort) || !isResidualExtract(residualExtract, originalWort)) return undefined;
  const alcoholByVolume = estimateAlcoholByVolume(originalWort, residualExtract);
  if (alcoholByVolume === undefined) return undefined;
  if (residualExtract !== 0) return {originalWort, residualExtract, alcoholByVolume};

  // Older records used zero for an unknown residual extract. Without archived
  // provenance, only a matching final measurement establishes an actual zero.
  const endedAt = brew.endDate == null ? NaN : new Date(brew.endDate).getTime();
  const latest = measurements && Number.isFinite(endedAt) && latestResidualMeasurement(brew, measurements, endedAt, startedAt);
  return latest && latest.plato === 0
    ? {originalWort, residualExtract, alcoholByVolume, measurementId: latest.id, measuredAt: latest.measuredAt} : undefined;
};
