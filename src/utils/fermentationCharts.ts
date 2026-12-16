import {FinishedBrew} from '../model/FinishedBrew';
import {FermentationGuidance} from '../model/Fermentation';
import {BubbleActivityRange} from '../model/Fermentation';

export interface FermentationChartWindow {from: number; to: number; ticks: number[];}
export const FERMENTATION_CHART_MARGIN = {top: 8, right: 12, bottom: 8, left: 4};
/** Prefer the batch epoch. Only the original, loaded main-fermentation run is a fallback. */
export const fermentationStartTime = (brew: FinishedBrew, guidance?: FermentationGuidance, now = Date.now()): number | undefined => {
  const canonical = Date.parse(brew.fermentationStartedAt ?? '');
  if (Number.isFinite(canonical) && canonical <= now) return canonical;
  if (guidance?.phases.status !== 'loaded') return undefined;
  const runs = guidance.phases.data?.filter(run => run.finishedBeerId === brew.id)
    .slice().sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  const original = runs?.[0];
  // A later/repeated phase alone does not establish the beginning of the brew.
  const start = original?.state === 'FERMENTATION' ? Date.parse(original.startedAt) : NaN;
  return Number.isFinite(start) && start <= now ? start : undefined;
};

/** Canonical brew start only; missing/invalid lifecycle dates use a bounded range. */
export const fermentationChartWindow = (range: BubbleActivityRange, now: number, startedAt?: number, endedAt?: number): FermentationChartWindow => {
  const validStart = Number.isFinite(startedAt) && startedAt! <= now;
  const to = Number.isFinite(endedAt) && endedAt! <= now && (!validStart || endedAt! >= startedAt!) ? endedAt! : now;
  const duration = (range === '6h' ? 6 : range === '24h' ? 24 : 7 * 24) * 3_600_000;
  const from = validStart ? (range === 'all' ? startedAt! : Math.max(startedAt!, to - duration)) : to - duration;
  const span = to - from;
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400];
  const target = Math.max(1000, span / 5);
  const step = (steps.find(seconds => seconds * 1000 >= target) ?? Math.ceil(target / 86_400_000) * 86400) * 1000;
  const ticks: number[] = [];
  if (step < 86_400_000) {
    for (let tick = Math.ceil(from / step) * step; tick <= to; tick += step) ticks.push(tick);
  } else {
    const tick = new Date(from);
    tick.setHours(0, 0, 0, 0);
    if (tick.getTime() < from) tick.setDate(tick.getDate() + 1);
    while (tick.getTime() <= to) {
      ticks.push(tick.getTime());
      tick.setDate(tick.getDate() + step / 86_400_000);
    }
  }
  return {from, to, ticks};
};
/** Each plot follows its own observations. Empty plots keep a deterministic window. */
export const measurementChartWindow = (range: BubbleActivityRange, timestamps: number[], startedAt?: number): FermentationChartWindow => {
  const latest = timestamps.filter(Number.isFinite).reduce((max, value) => Math.max(max, value), -Infinity);
  if (!Number.isFinite(latest) && !Number.isFinite(startedAt)) return {from: 0, to: 0, ticks: []};
  const end = Number.isFinite(latest) ? latest : startedAt!;
  return fermentationChartWindow(range, end, startedAt);
};

export const formatFermentationTime = (value: number, window?: FermentationChartWindow): string => {
  const options: Intl.DateTimeFormatOptions = {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'};
  if (window && window.to - window.from >= 300 * 86_400_000) options.year = 'numeric';
  if (window && window.to - window.from < 300_000) options.second = '2-digit';
  const formatter = new Intl.DateTimeFormat('de-DE', options);
  // Repeated local times at the DST boundary must remain distinguishable.
  if (window && window.ticks.filter(tick => formatter.format(tick) === formatter.format(value)).length > 1) options.timeZoneName = 'shortOffset';
  return new Intl.DateTimeFormat('de-DE', options).format(new Date(value));
};

/** Rendering separators, never measurements: no numeric series values, no tooltip entry. */
export const chartRowsWithGaps = <T extends {timestamp: number; segment?: number}>(points: T[], window?: FermentationChartWindow): (Partial<T> & {timestamp: number; chartGap?: true})[] => {
  if (!points.length && window) return [{timestamp: window.from, chartGap: true}, {timestamp: window.to, chartGap: true}] as (Partial<T> & {timestamp: number; chartGap: true})[];
  return points.flatMap((point, index) => {
    const previous = points[index - 1];
    return previous && previous.segment !== point.segment
      ? [{timestamp: previous.timestamp + (point.timestamp - previous.timestamp) / 2, chartGap: true as const} as Partial<T> & {timestamp: number; chartGap: true}, point]
      : [point];
  });
};
