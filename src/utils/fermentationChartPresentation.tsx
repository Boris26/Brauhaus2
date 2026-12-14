import React from 'react';
import {Line} from 'recharts';

interface Row {timestamp: number; segment?: number; startsNewSegment?: boolean | null; chartGap?: true; [key: string]: unknown;}
const valid = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Endpoints are existing observations. Separators have no numeric series values. */
export const visualBridges = (rows: Row[], key: string): Row[] => {
  const bridges: Row[] = [];
  let previous: Row | undefined;
  let interrupted = false;
  let marked = false;
  rows.forEach(row => {
    marked ||= !!row.startsNewSegment;
    if (!valid(row[key])) { interrupted = true; return; }
    if (previous && (interrupted || previous.segment !== row.segment)) {
      const description = marked || previous.startsNewSegment ? 'Messunterbrechung' : 'Unbekannter Verlauf / fehlender Messwert';
      bridges.push({...previous, bridgeDescription: description}, {...row, bridgeDescription: description}, {timestamp: row.timestamp});
    }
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
  return row && valid(row[key]) && !connected(rows[index - 1]) && !connected(rows[index + 1])
    ? <circle key={index} cx={props.cx} cy={props.cy} r={3} fill={props.stroke} stroke="var(--bg-panel)" />
    : <React.Fragment key={index} />;
};

export const gapLine = (rows: Row[], key: string, axis: string) => {
  const bridges = visualBridges(rows, key);
  // Recharts falls back to the full chart dataset for an empty Line.data array.
  if (!bridges.length) return null;
  return <Line key={`${key}-bridge`} data={bridges} dataKey={key} yAxisId={axis}
    type="linear" stroke="var(--text-secondary)" strokeDasharray="5 4" strokeWidth={1.5}
    dot={(props: any) => props.payload?.bridgeDescription
      ? <circle key={props.index} cx={props.cx} cy={props.cy} r={5} fill="transparent" stroke="none"><title>{props.payload.bridgeDescription} · nur visuelle Verbindung</title></circle>
      : <React.Fragment key={props.index} />}
    activeDot={false} connectNulls={false} isAnimationActive={false} legendType="none" tooltipType="none" />;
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
