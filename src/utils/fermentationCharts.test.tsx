import React from 'react';
import {render, screen} from '@testing-library/react';
import TemperatureChart, {buildFermentationChartData} from '../containers/MainView/FinishBrewsBeers/FermentationMeasurements/FermentationMeasurementsChart/FermentationMeasurementsChart';
import BubbleChart, {buildBubbleActivityChartData} from '../containers/MainView/FinishBrewsBeers/FermentationMeasurements/BubbleActivityChart/BubbleActivityChart';
import {chartRowsWithGaps, fermentationChartWindow, formatFermentationTime, fermentationStartTime} from './fermentationCharts';

jest.mock('recharts', () => {
  const React = require('react');
  const Container = ({children}: any) => <div>{children}</div>;
  return {ResponsiveContainer: Container, LineChart: ({children, margin, data}: any) => <div data-testid="plot" data-margin={JSON.stringify(margin)} data-rows={JSON.stringify(data)}>{children}</div>,
    XAxis: ({domain, ticks, interval, hide}: any) => hide ? null : <div data-testid="x-axis" data-domain={JSON.stringify(domain)} data-ticks={JSON.stringify(ticks)} data-interval={interval}/>,
    YAxis: ({width, orientation}: any) => <div data-testid="y-axis" data-width={width} data-orientation={orientation ?? 'left'}/>,
    Line: ({dataKey, connectNulls, data, xAxisId}: any) => <div data-testid="line" data-key={dataKey} data-connect={String(connectNulls)} data-x-axis={String(xAxisId)} data-rows={JSON.stringify(data)}/>,
    CartesianGrid: () => null, Legend: () => null, Tooltip: () => null, ReferenceLine: () => null};
});

const now = Date.parse('2026-12-14T14:50:00Z');
const activity = (index: number, startsNewSegment = false) => ({id: String(index + 1), deviceId: 'sensor', sequence: index + 1, bubbleCount: 0, averagePressureDeltaPa: 0, windowSeconds: 60, windowEndedAt: new Date(now - 300_000 + index * 60_000).toISOString(), startsNewSegment});

it('gives both diagrams identical domains, ticks and plot margins even when one has no data', () => {
  const window = fermentationChartWindow('6h', now, now - 600_000);
  render(<><TemperatureChart measurements={[]} timeWindow={window}/><BubbleChart activity={[activity(0)]} timeWindow={window}/></>);
  const axes = screen.getAllByTestId('x-axis');
  expect(axes).toHaveLength(2);
  ['data-domain', 'data-ticks', 'data-interval'].forEach(attribute => expect(axes[0].getAttribute(attribute)).toBe(axes[1].getAttribute(attribute)));
  expect(axes[0]).toHaveAttribute('data-domain', JSON.stringify([now - 600_000, now]));
  const plots = screen.getAllByTestId('plot');
  expect(plots[0].getAttribute('data-margin')).toBe(plots[1].getAttribute('data-margin'));
  screen.getAllByTestId('y-axis').forEach(axis => expect(axis).toHaveAttribute('data-width', '72'));
  expect(JSON.parse(plots[0].getAttribute('data-rows')!)).toEqual([]);
});

it('isolates a marked paused activity aggregate without changing count, pressure or active duration', () => {
  const actual = [activity(0), activity(1, true), activity(2)];
  const points = buildBubbleActivityChartData(actual);
  expect(points.map(point => point.segment)).toEqual([0, 1, 2]);
  expect(points.map(point => point.averagePressureDeltaPa)).toEqual([0, 0, 0]);
  const drawn = chartRowsWithGaps(points);
  expect(drawn.filter(row => !row.chartGap)).toEqual(points);
  expect(drawn.filter(row => row.chartGap)).toHaveLength(2);
  drawn.filter(row => row.chartGap).forEach(row => {
    expect(row).not.toHaveProperty('averagePressureDeltaPa');
    expect(row).not.toHaveProperty('bubblesPerMinute');
  });
});

it('breaks a short temperature pause explicitly even below the heartbeat gap threshold', () => {
  const readings = [0, 1, 2].map(index => ({id: String(index), finishedBeerId: 'brew', source: 'SENSOR' as const, measuredAt: new Date(now - 120_000 + index * 60_000).toISOString(), beerTemperatureC: 20, startsNewSegment: index === 1}));
  const points = buildFermentationChartData(readings);
  expect(points.map(point => point.segment)).toEqual([0, 1, 1]);
  expect(chartRowsWithGaps(points).filter(row => row.chartGap)).toHaveLength(1);
});

it('does not smooth pressure, coerce missing values, or interpolate between incomplete observations', () => {
  const points = buildBubbleActivityChartData([{...activity(0), averagePressureDeltaPa: 0.01}, {...activity(1), averagePressureDeltaPa: null}, {...activity(2), averagePressureDeltaPa: -0.02}]);
  expect(points.map(point => point.averagePressureDeltaPa)).toEqual([0.01, null, -0.02]);
  render(<BubbleChart activity={[activity(0), activity(1, true), activity(2)]} timeWindow={fermentationChartWindow('6h', now)}/>);
  screen.getAllByTestId('line').forEach(line => expect(line).toHaveAttribute('data-connect', 'false'));
});

it('uses a bounded number of series and linear rendering rows for thousands of segment boundaries', () => {
  const values = Array.from({length: 1000}, (_, index) => activity(index, true));
  const window = fermentationChartWindow('all', now + 60_000_000, Date.parse(values[0].windowEndedAt));
  render(<BubbleChart activity={values} timeWindow={window}/>);
  expect(screen.getAllByTestId('line')).toHaveLength(4);
  expect(JSON.parse(screen.getByTestId('plot').getAttribute('data-rows')!)).toHaveLength(1000);
  expect(screen.getAllByTestId('line').some(line => JSON.parse(line.getAttribute('data-rows')!).length === 1999)).toBe(true);
});

it('uses the canonical fermentation start for all', () => {
  const window = fermentationChartWindow('all', now, now - 7 * 86_400_000);
  expect(window.from).toBe(now - 7 * 86_400_000);
  expect(window.to).toBe(now);
  expect(window.ticks.every(tick => tick >= window.from && tick <= now)).toBe(true);
});

it('uses different current-time domains for different independent selections', () => {
  render(<><TemperatureChart measurements={[]} timeWindow={fermentationChartWindow('6h', now)}/><BubbleChart activity={[]} timeWindow={fermentationChartWindow('24h', now)}/></>);
  const axes = screen.getAllByTestId('x-axis');
  expect(axes[0].getAttribute('data-domain')).not.toBe(axes[1].getAttribute('data-domain'));
  expect(JSON.parse(axes[0].getAttribute('data-domain')!)[1]).toBe(now);
  expect(JSON.parse(axes[1].getAttribute('data-domain')!)[1]).toBe(now);
});

it.each([10 / 60, 2, 8])('caps a 6h window by a %s hour fermentation rather than first measurement', hours => {
  const start = now - hours * 3_600_000;
  const window = fermentationChartWindow('6h', now, start);
  expect(window.from).toBe(Math.max(start, now - 6 * 3_600_000));
  expect(window.to).toBe(now);
  expect(window.ticks.length).toBeLessThanOrEqual(6);
  expect(new Set(window.ticks.map(value => formatFermentationTime(value, window))).size).toBe(window.ticks.length);
});
it('grows locally, slides after the range limit and freezes at the actual completion', () => {
  const start = now - 600_000;
  expect(fermentationChartWindow('6h', now + 30_000, start).from).toBe(start);
  expect(fermentationChartWindow('6h', now + 30_000, start).to).toBe(now + 30_000);
  const end = now - 60_000;
  expect(fermentationChartWindow('all', now, start, end)).toEqual(fermentationChartWindow('all', now + 86_400_000, start, end));
  expect(fermentationChartWindow('all', now, start, end)).toMatchObject({from: start, to: end});
  expect(fermentationChartWindow('6h', now, now - 8 * 3_600_000, end).from).toBe(end - 6 * 3_600_000);
});
it.each([undefined, NaN, now + 1])('handles unavailable or invalid start %s without substituting measurements', start => {
  expect(fermentationChartWindow('6h', now, start)).toMatchObject({from: now - 6 * 3_600_000, to: now});
});
it('handles a just-started fermentation, short ticks and invalid completion dates', () => {
  expect(fermentationChartWindow('6h', now, now)).toMatchObject({from: now, to: now});
  const window = fermentationChartWindow('6h', now, now - 10_000, now + 1000);
  expect(window.to).toBe(now);
  const labels = window.ticks.map(tick => formatFermentationTime(tick, window));
  expect(new Set(labels).size).toBe(labels.length);
  expect(window.ticks.every(tick => tick % 1000 === 0)).toBe(true);
  expect(fermentationChartWindow('all', now, now - 1000, now - 2000).to).toBe(now);
});
it('keeps the first marked calibration window and its regular successor in one segment', () => {
  const values = [activity(0, true), activity(1), activity(2)];
  expect(buildBubbleActivityChartData(values).map(row => row.segment)).toEqual([0, 0, 0]);
  expect(chartRowsWithGaps(buildBubbleActivityChartData(values)).filter(row => row.chartGap)).toHaveLength(0);
});

it('uses the same complete lifecycle bounds in both diagrams, regardless of available observations', () => {
  const start = now - 10 * 86_400_000;
  const end = now - 86_400_000;
  const window = fermentationChartWindow('all', now, start, end);
  render(<><TemperatureChart measurements={[]} timeWindow={window}/><BubbleChart activity={[activity(0)]} timeWindow={fermentationChartWindow('all', now, start, end)}/></>);
  const axes = screen.getAllByTestId('x-axis');
  expect(axes[0]).toHaveAttribute('data-domain', JSON.stringify([start, end]));
  expect(axes[1].getAttribute('data-domain')).toBe(axes[0].getAttribute('data-domain'));
  expect(axes[1].getAttribute('data-ticks')).toBe(axes[0].getAttribute('data-ticks'));
});

it('resolves the original loaded main-fermentation run when the list response omits the epoch', () => {
  const brew: any = {id: 'brew', fermentationStartedAt: null};
  const original = {finishedBeerId: 'brew', state: 'FERMENTATION', startedAt: new Date(now - 30 * 60_000).toISOString()};
  const later = {finishedBeerId: 'brew', state: 'DIACETYL_REST', startedAt: new Date(now - 10 * 60_000).toISOString()};
  const guidance: any = {phases: {status: 'loaded', data: [later, original]}};
  const start = fermentationStartTime(brew, guidance, now);
  expect(fermentationChartWindow('6h', now, start).from).toBe(now - 30 * 60_000);
  expect(fermentationStartTime({...brew, fermentationStartedAt: new Date(now - 60 * 60_000).toISOString()}, guidance, now)).toBe(now - 60 * 60_000);
  expect(fermentationStartTime(brew, {phases: {status: 'loading', data: [original]}} as any)).toBeUndefined();
  expect(fermentationStartTime(brew, {phases: {status: 'loaded', data: [later]}} as any)).toBeUndefined();
  expect(fermentationStartTime(brew, {phases: {status: 'loaded', data: [{...original, finishedBeerId: 'other'}]}} as any)).toBeUndefined();
});

it('does not silently accept future epochs or future initial runs', () => {
  const brew: any = {id: 'brew', fermentationStartedAt: new Date(now + 3_600_000).toISOString()};
  expect(fermentationStartTime(brew, undefined, now)).toBeUndefined();
  expect(fermentationStartTime(brew, {phases: {status: 'loaded', data: [{finishedBeerId: 'brew', state: 'FERMENTATION', startedAt: brew.fermentationStartedAt}]}} as any, now)).toBeUndefined();
});

it('anchors each independent range at its own latest measurement, including stale history', () => {
  const {measurementChartWindow} = require('./fermentationCharts');
  const start = now - 20 * 86_400_000;
  const temperatureEnd = now - 3 * 86_400_000;
  const activityEnd = now - 2 * 86_400_000;
  expect(measurementChartWindow('6h', [NaN, start, temperatureEnd], start)).toMatchObject({from: temperatureEnd - 6 * 3_600_000, to: temperatureEnd});
  expect(measurementChartWindow('all', [start, activityEnd], start)).toMatchObject({from: start, to: activityEnd});
  expect(measurementChartWindow('6h', [], start)).toMatchObject({from: start, to: start});
  expect(measurementChartWindow('6h', [])).toEqual({from: 0, to: 0, ticks: []});
});
