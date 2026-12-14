import React from 'react';
import {render} from '@testing-library/react';
import {isolatedDot, temperatureDomain, visualBridges} from './fermentationChartPresentation';
import TemperatureChart, {buildFermentationChartData} from '../containers/MainView/FinishBrewsBeers/FermentationMeasurements/FermentationMeasurementsChart/FermentationMeasurementsChart';
import BubbleChart, {buildBubbleActivityChartData, pressurePresentation} from '../containers/MainView/FinishBrewsBeers/FermentationMeasurements/BubbleActivityChart/BubbleActivityChart';
import {chartRowsWithGaps, fermentationChartWindow} from './fermentationCharts';

jest.mock('recharts', () => {
  const React = require('react');
  const actual = jest.requireActual('recharts');
  return {...actual, ResponsiveContainer: ({children}: any) => React.cloneElement(children, {width: 800, height: 230})};
});
const now = Date.parse('2026-12-14T12:00:00Z');
const readings = [0, 1, 2].map(index => ({id: String(index), finishedBeerId: 'b', source: 'SENSOR' as const, measuredAt: new Date(now - (2 - index) * 3_600_000).toISOString(), beerTemperatureC: 20}));
const activity = [0.05, 0.15, 3, 5, 7, 9].map((pressure, index) => ({deviceId: 'd', sequence: index, bubbleCount: 0, windowSeconds: 60, averagePressureDeltaPa: pressure, windowEndedAt: new Date(now - (5 - index) * 60_000).toISOString()}));

it('keeps historical change-driven temperatures connected and constant readings legible', () => {
  expect(buildFermentationChartData(readings).map(row => row.segment)).toEqual([0, 0, 0]);
  const domain = temperatureDomain([20, 20]);
  expect(domain[0]).toBeLessThan(20); expect(domain[1]).toBeGreaterThan(20);
  expect(domain[1] - domain[0]).toBeGreaterThanOrEqual(2);
  const {container} = render(<TemperatureChart measurements={readings} timeWindow={fermentationChartWindow('6h', now)}/>);
  const paths = container.querySelectorAll('.recharts-line-curve[d]');
  expect(paths).toHaveLength(1);
  expect(paths[0].getAttribute('d')?.match(/L/g)).toHaveLength(2);
  expect(container.querySelectorAll('.recharts-line-dots circle')).toHaveLength(0);
});

it('renders marked interruptions as dashed bridges between real endpoints', () => {
  const points = buildFermentationChartData(readings.map((row, i) => ({...row, startsNewSegment: i === 1})));
  const bridges = visualBridges(chartRowsWithGaps(points), 'beerTemperature');
  expect(bridges.slice(0, 2).map(row => row.timestamp)).toEqual(points.slice(0, 2).map(row => row.timestamp));
  expect(bridges[0].bridgeDescription).toBe('Messunterbrechung');
  const {container} = render(<TemperatureChart measurements={readings.map((row, i) => ({...row, startsNewSegment: i === 1}))} timeWindow={fermentationChartWindow('6h', now)}/>);
  expect(container.querySelector('path.recharts-line-curve[stroke-dasharray="5 4"]')).toBeInTheDocument();
});

it('labels missing values as unknown, preserves zero and shows isolated observations', () => {
  const rows = [{timestamp: 1, value: 0, segment: 0}, {timestamp: 2, segment: 0}, {timestamp: 3, value: 2, segment: 0}];
  expect(visualBridges(rows, 'value')[0]).toMatchObject({value: 0, bridgeDescription: 'Unbekannter Verlauf / fehlender Messwert'});
  expect(isolatedDot(rows, 'value')({index: 0, cx: 1, cy: 1, stroke: 'red'}).type).toBe('circle');
  expect(temperatureDomain([])).toEqual([0, 5]);
});

it('smooths only display copies, resets at gaps and preserves null and raw zero', () => {
  const points = buildBubbleActivityChartData(activity);
  const snapshot = JSON.stringify(points);
  const smoothed = pressurePresentation(points, true);
  expect(smoothed[0].averagePressureDeltaPa).toBe(0);
  expect(smoothed[2].averagePressureDeltaPa).toBeCloseTo(3.2 / 3);
  expect(pressurePresentation(points, false)).toBe(points);
  expect(JSON.stringify(points)).toBe(snapshot);
  const interrupted = pressurePresentation([{...points[0], averagePressureDeltaPa: null}, {...points[1], segment: 1}], true);
  expect(interrupted.map(p => p.averagePressureDeltaPa)).toEqual([null, .15]);
  const {container} = render(<BubbleChart activity={activity} timeWindow={fermentationChartWindow('6h', now)} smoothPressure={false}/>);
  expect(container.querySelectorAll('.recharts-line-curve[d]')).toHaveLength(2);
  expect(container.querySelectorAll('.recharts-line-dots circle')).toHaveLength(0);
});

it('groups dense action labels without losing their exact event lines or tooltip details', () => {
  const actions = Array.from({length: 12}, (_, index) => ({actionId: String(index), status: 'COMPLETED', completedAt: new Date(now - 60_000 + index * 1000).toISOString(), name: `Hopfen ${index}`, amount: 10, unit: 'GRAMS', sourceType: 'DRY_HOP'}));
  const {container} = render(<TemperatureChart measurements={readings} actions={actions as any} timeWindow={fermentationChartWindow('6h', now)}/>);
  expect(container.querySelectorAll('line.recharts-reference-line-line[stroke-dasharray="4 3"]')).toHaveLength(12);
  const labels = container.querySelectorAll('g[tabindex="0"][aria-label]');
  expect(labels).toHaveLength(1);
  expect(labels[0].querySelector('title')?.textContent).toContain('Hopfen 11 10 g');
  expect(labels[0].querySelector('text')).toHaveTextContent('×12');
});

it('draws a single measured zero as a visible dot and leaves empty histories empty', () => {
  const window = fermentationChartWindow('6h', now);
  const {container, rerender} = render(<TemperatureChart measurements={[{...readings[0], beerTemperatureC: 0}]} timeWindow={window}/>);
  expect(container.querySelector('.recharts-line-dots circle[r="3"]')).toBeInTheDocument();
  rerender(<TemperatureChart measurements={[]} timeWindow={window}/>);
  expect(container.querySelectorAll('.recharts-line-curve[d], .recharts-line-dots circle')).toHaveLength(0);
});
