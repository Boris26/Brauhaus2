import React from 'react';
import {Line, usePlotArea} from 'recharts';

interface Row {timestamp: number; segment?: number; startsNewSegment?: boolean | null; chartGap?: true; sources?: Record<string, 'MANUAL' | 'SENSOR'>; [key: string]: unknown;}
export const FERMENTATION_VISUAL_X_AXIS_ID = 'visual';
const valid = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Endpoints are existing observations. Separators have no numeric series values. */
export const visualBridges = (rows: Row[], key: string, kind: 'gap' | 'manual' | 'regular' = 'gap'): Row[] => {
  const bridges: Row[] = [];
  let previous: Row | undefined;
  let first: Row | undefined;
  let interrupted = false;
  let marked = false;
  rows.forEach(row => {
    marked ||= !!row.startsNewSegment;
    if (!valid(row[key])) { interrupted = true; return; }
    if (previous && (interrupted || previous.segment !== row.segment)) {
      // Provenance belongs to this series' actual endpoints, not the combined row.
      const manual = previous.sources?.[key] === 'MANUAL' && row.sources?.[key] === 'MANUAL';
      const boundary = previous.segment !== row.segment;
      const connectionKind = manual ? 'manual' : boundary ? 'gap' : 'regular';
      if (kind === connectionKind) {
        const description = marked || (previous !== first && previous.startsNewSegment) ? 'Messunterbrechung' : 'Unbekannter Verlauf / fehlender Messwert';
        bridges.push({...previous, bridgeDescription: description}, {...row, bridgeDescription: description}, {timestamp: row.timestamp});
      }
    }
    first ??= row;
    previous = row;
    interrupted = false;
    marked = false;
  });
  return bridges;
};

export const isolatedDot = (rows: Row[], key: string) => (props: any): React.ReactElement<SVGElement> => {
  const index = props.index as number;
  const row = rows[index];
  const connected = (other?: Row) => other && valid(other[key]) && other.segment === row?.segment;
  return row && valid(row[key]) && (row.sources?.[key] === 'MANUAL' || (!connected(rows[index - 1]) && !connected(rows[index + 1])))
    ? <circle key={index} cx={props.cx} cy={props.cy} r={3} fill={props.stroke} stroke="var(--bg-panel)" />
    : <React.Fragment key={index} />;
};

export const gapLine = (rows: Row[], key: string, axis: string) => {
  const bridges = visualBridges(rows, key);
  // Recharts falls back to the full chart dataset for an empty Line.data array.
  if (!bridges.length) return null;
  return <Line key={`${key}-bridge`} xAxisId={FERMENTATION_VISUAL_X_AXIS_ID} data={bridges} dataKey={key} yAxisId={axis}
    type="linear" stroke="var(--text-secondary)" strokeDasharray="5 4" strokeWidth={1.5}
    pointerEvents="none" dot={(props: any) => props.payload?.bridgeDescription
      ? <circle key={props.index} cx={props.cx} cy={props.cy} r={5} fill="transparent" stroke="none"><title>{props.payload.bridgeDescription} · nur visuelle Verbindung</title></circle>
      : <React.Fragment key={props.index} />}
    activeDot={false} connectNulls={false} isAnimationActive={false} legendType="none" tooltipType="none" />;
};

/** Straight visual connection between measured manual endpoints; never a tooltip series. */
export const manualLine = (rows: Row[], key: string, axis: string, color: string, kind: 'manual' | 'regular' = 'manual') => {
  const bridges = visualBridges(rows, key, kind);
  if (!bridges.length) return null;
  return <Line key={`${key}-${kind}`} xAxisId={FERMENTATION_VISUAL_X_AXIS_ID} data={bridges} dataKey={key} yAxisId={axis}
    type="linear" stroke={color} strokeWidth={2.5} dot={false} activeDot={false}
    pointerEvents="none" connectNulls={false} isAnimationActive={false} legendType="none" tooltipType="none" />;
};

export const temperatureDomain = (values: number[]): [number, number] => {
  const finite = values.filter(valid);
  if (!finite.length) return [0, 5];
  const min = finite.reduce((a, b) => Math.min(a, b));
  const max = finite.reduce((a, b) => Math.max(a, b));
  const span = Math.max(2, max - min);
  const center = (min + max) / 2;
  return [Math.floor((center - span * .6) * 10) / 10, Math.ceil((center + span * .6) * 10) / 10];
};

/** Rounded, padded display axes; observations are never clamped or rewritten. */
export const numericAxis = (values: unknown[], bubbles = false): {domain: [number, number]; ticks: number[]} => {
  const finite = values.filter(valid);
  const min = finite.length ? finite.reduce((a, b) => Math.min(a, b)) : 0;
  const max = finite.length ? finite.reduce((a, b) => Math.max(a, b)) : (bubbles ? 4 : 1);
  const padding = Math.max(1, max - min, Math.abs(max) * .1) * .12;
  const low = bubbles ? 0 : min - padding;
  const high = bubbles ? Math.max(4, max + padding) : max + padding;
  const rawStep = (high - low) / 5;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step = ([1, 2, 2.5, 5, 10].find(value => value * magnitude >= rawStep) ?? 10) * magnitude;
  const from = Math.floor(low / step);
  const to = Math.ceil(high / step);
  const ticks = Array.from({length: to - from + 1}, (_, index) => Number(((from + index) * step).toPrecision(12)));
  return {domain: [ticks[0], ticks[ticks.length - 1]], ticks};
};

// Recharts clips regular dots with the Line, but renders hover dots separately.
export const ClippedActiveDot = ({cx, cy, r = 4, fill, stroke, strokeWidth}: any) => {
  const plot = usePlotArea();
  const id = React.useId();
  if (!plot) return null;
  return <g><defs><clipPath id={id}><rect x={plot.x} y={plot.y} width={plot.width} height={plot.height}/></clipPath></defs>
    <circle clipPath={`url(#${id})`} cx={cx} cy={cy} r={r} fill={fill} stroke={stroke} strokeWidth={strokeWidth}/></g>;
};
