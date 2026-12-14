import React from 'react';
import {render, screen} from '@testing-library/react';
import TemperatureChart, {buildFermentationChartData} from '../containers/MainView/FinishBrewsBeers/FermentationMeasurements/FermentationMeasurementsChart/FermentationMeasurementsChart';
import BubbleChart, {buildBubbleActivityChartData} from '../containers/MainView/FinishBrewsBeers/FermentationMeasurements/BubbleActivityChart/BubbleActivityChart';
import {chartRowsWithGaps, fermentationChartWindow} from './fermentationCharts';

jest.mock('recharts', () => {
  const React = require('react');
  const Container = ({children}: any) => <div>{children}</div>;
  return {ResponsiveContainer: Container, LineChart: ({children, margin, data}: any) => <div data-testid="plot" data-margin={JSON.stringify(margin)} data-rows={JSON.stringify(data)}>{children}</div>,
    XAxis: ({domain, ticks, interval}: any) => <div data-testid="x-axis" data-domain={JSON.stringify(domain)} data-ticks={JSON.stringify(ticks)} data-interval={interval}/>,
    YAxis: ({width, orientation}: any) => <div data-testid="y-axis" data-width={width} data-orientation={orientation ?? 'left'}/>,
    Line: ({dataKey, connectNulls}: any) => <div data-testid="line" data-key={dataKey} data-connect={String(connectNulls)}/>,
    CartesianGrid: () => null, Legend: () => null, Tooltip: () => null, ReferenceLine: () => null};
});

const now = Date.parse('2026-12-14T14:50:00Z');
const activity = (index: number, startsNewSegment = false) => ({id: String(index + 1), deviceId: 'sensor', sequence: index + 1, bubbleCount: 0, averagePressureDeltaPa: 0, windowSeconds: 60, windowEndedAt: new Date(now - 300_000 + index * 60_000).toISOString(), startsNewSegment});

it('gives both diagrams identical domains, ticks and plot margins even when one has no data', () => {
  const window = fermentationChartWindow('6h', now);
  render(<><TemperatureChart measurements={[]} timeWindow={window}/><BubbleChart activity={[activity(0)]} timeWindow={window}/></>);
  const axes = screen.getAllByTestId('x-axis');
  expect(axes).toHaveLength(2);
  ['data-domain', 'data-ticks', 'data-interval'].forEach(attribute => expect(axes[0].getAttribute(attribute)).toBe(axes[1].getAttribute(attribute)));
  expect(axes[0]).toHaveAttribute('data-domain', JSON.stringify([now - 6 * 3_600_000, now]));
  const plots = screen.getAllByTestId('plot');
  expect(plots[0].getAttribute('data-margin')).toBe(plots[1].getAttribute('data-margin'));
  screen.getAllByTestId('y-axis').forEach(axis => expect(axis).toHaveAttribute('data-width', '72'));
  expect(JSON.parse(plots[0].getAttribute('data-rows')!)).toEqual([{timestamp: window.from, chartGap: true}, {timestamp: window.to, chartGap: true}]);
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
  const window = fermentationChartWindow('all', now + 60_000_000, values.map(value => Date.parse(value.windowEndedAt)));
  render(<BubbleChart activity={values} timeWindow={window}/>);
  expect(screen.getAllByTestId('line')).toHaveLength(4);
  expect(JSON.parse(screen.getByTestId('plot').getAttribute('data-rows')!)).toHaveLength(1999);
});

it('uses the combined earliest real instant for all and never lets future data extend the common window', () => {
  const window = fermentationChartWindow('all', now, [now - 1000, now - 7 * 86_400_000, now + 100_000]);
  expect(window.from).toBe(now - 7 * 86_400_000);
  expect(window.to).toBe(now);
  expect(window.ticks[0]).toBe(window.from);
  expect(window.ticks.at(-1)).toBe(now);
});

it('uses different current-time domains for different independent selections', () => {
  render(<><TemperatureChart measurements={[]} timeWindow={fermentationChartWindow('6h', now)}/><BubbleChart activity={[]} timeWindow={fermentationChartWindow('24h', now)}/></>);
  const axes = screen.getAllByTestId('x-axis');
  expect(axes[0].getAttribute('data-domain')).not.toBe(axes[1].getAttribute('data-domain'));
  expect(JSON.parse(axes[0].getAttribute('data-domain')!)[1]).toBe(now);
  expect(JSON.parse(axes[1].getAttribute('data-domain')!)[1]).toBe(now);
});
