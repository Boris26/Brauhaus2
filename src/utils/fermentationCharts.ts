import {BubbleActivityRange} from '../model/Fermentation';

export interface FermentationChartWindow {from: number; to: number; ticks: number[];}
export const FERMENTATION_CHART_MARGIN = {top: 8, right: 12, bottom: 8, left: 4};
export const fermentationChartWindow = (range: BubbleActivityRange, now: number, timestamps: number[] = []): FermentationChartWindow => {
  const duration = (range === '6h' ? 6 : range === '24h' ? 24 : 7 * 24) * 3_600_000;
  const finite = timestamps.filter(value => Number.isFinite(value) && value <= now);
  const from = range === 'all' && finite.length ? finite.reduce((min, value) => Math.min(min, value), now - 60_000) : now - duration;
  return {from, to: now, ticks: Array.from({length: 7}, (_, index) => from + (now - from) * index / 6)};
};
export const formatFermentationTime = (value: number): string => new Intl.DateTimeFormat('de-DE', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
}).format(new Date(value));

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
