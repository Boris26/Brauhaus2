import {createElement, ReactElement} from 'react';
import {BubbleActivityRange} from '../model/Fermentation';

export type FermentationChartDomain = [number, number];

export const FERMENTATION_CHART_RANGES: [BubbleActivityRange, string][] = [
  ['6h', '6 h'], ['24h', '24 h'], ['7d', '7 Tage'], ['all', 'Alles'],
];

const HOURS: Record<Exclude<BubbleActivityRange, 'all'>, number> = {'6h': 6, '24h': 24, '7d': 168};

export const relativeFermentationDomain = (range: BubbleActivityRange, now: number): FermentationChartDomain | undefined =>
  range === 'all' ? undefined : [now - HOURS[range] * 60 * 60 * 1000, now];

export const fermentationHistoryDomain = (timestamps: number[]): FermentationChartDomain | undefined => {
  let first = Infinity;
  let last = -Infinity;
  for (const timestamp of timestamps) {
    if (!Number.isFinite(timestamp)) continue;
    first = Math.min(first, timestamp);
    last = Math.max(last, timestamp);
  }
  if (!Number.isFinite(first)) return undefined;
  // Give an isolated record a visible time scale without adding chart data.
  return first === last ? [first - 30_000, last + 30_000] : [first, last];
};

export const withinFermentationDomain = (timestamp: number, domain?: FermentationChartDomain): boolean =>
  Number.isFinite(timestamp) && (!domain || (timestamp >= domain[0] && timestamp <= domain[1]));

/** Recharts needs x coordinates to draw an empty time axis. These carry no measured values. */
export const chartRowsWithTimeAxis = <Row extends {timestamp: number}>(rows: Row[], domain?: FermentationChartDomain): (Row | {timestamp: number})[] =>
  rows.length || !domain ? rows : domain.map(timestamp => ({timestamp}));

const axisTimeFormatter = new Intl.DateTimeFormat('de-DE', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'});
const axisTimeFormatterWithSeconds = new Intl.DateTimeFormat('de-DE', {hour: '2-digit', minute: '2-digit', second: '2-digit'});

export const fermentationTimeAxis = (domain?: FermentationChartDomain) => {
  if (!domain) return {tickFormatter: (timestamp: number) => axisTimeFormatter.format(timestamp)};
  const [start, end] = domain;
  const span = end - start;
  const shortRange = span < 5 * 60_000;
  const intervals = shortRange ? 1 : 4;
  const formatter = shortRange ? axisTimeFormatterWithSeconds : axisTimeFormatter;
  return {
    ticks: Array.from({length: intervals + 1}, (_, index) => Math.round(start + span * index / intervals)),
    tickFormatter: (timestamp: number) => formatter.format(timestamp),
  };
};

/** A line can have single points between gaps. Only those need visible dots. */
export const isolatedMeasurementDot = <Point>(points: Point[], value: (point?: Point) => number | null | undefined) => (
  {index, cx, cy, stroke}: {index?: number; cx?: number; cy?: number; stroke?: string},
): ReactElement<SVGElement> => {
  if (index === undefined || !Number.isFinite(cx) || !Number.isFinite(cy) || value(points[index]) == null
    || value(points[index - 1]) != null || value(points[index + 1]) != null) {
    // Recharts renders null without a node, but its custom dot type only declares SVG elements.
    return null as unknown as ReactElement<SVGElement>;
  }
  return createElement('circle', {cx, cy, r: 2.5, fill: stroke}) as unknown as ReactElement<SVGElement>;
};
