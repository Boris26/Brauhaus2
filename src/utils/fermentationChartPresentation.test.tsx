import React from 'react';
import {LineChart, XAxis, YAxis} from 'recharts';
import {fireEvent, render, screen} from '@testing-library/react';
import {isolatedDot, temperatureDomain, visualBridges, numericAxis, ClippedActiveDot, manualLine} from './fermentationChartPresentation';
import TemperatureChart, {buildFermentationChartData} from '../containers/MainView/FinishBrewsBeers/FermentationMeasurements/FermentationMeasurementsChart/FermentationMeasurementsChart';
import BubbleChart, {buildBubbleActivityChartData, pressurePresentation} from '../containers/MainView/FinishBrewsBeers/FermentationMeasurements/BubbleActivityChart/BubbleActivityChart';
import {FermentationMeasurement} from '../model/Fermentation';
import {COLOR_SUCCESS, COLOR_INFO, COLOR_WARNING} from '../colors';
import {chartRowsWithGaps, fermentationChartWindow, fermentationStartTime} from './fermentationCharts';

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

it('connects sparse series in color, preserves zero and shows isolated observations', () => {
  const rows = [{timestamp: 1, value: 0, segment: 0}, {timestamp: 2, segment: 0}, {timestamp: 3, value: 2, segment: 0}];
  expect(visualBridges(rows, 'value')).toEqual([]);
  expect(visualBridges(rows, 'value', 'regular').slice(0, 2).map(row => row.value)).toEqual([0, 2]);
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

it.each([[], [0], [1000, 4000], [-500, 300], [-200, -200], [20, 20]].map(values => [values]))('pads both ends of a pressure axis for %j', values => {
  const axis = numericAxis(values);
  expect(axis.ticks[0]).toBe(axis.domain[0]);
  expect(axis.ticks[axis.ticks.length - 1]).toBe(axis.domain[1]);
  expect(axis.domain[1]).toBeGreaterThan(axis.domain[0]);
  values.forEach(value => {expect(value).toBeGreaterThan(axis.domain[0]); expect(value).toBeLessThan(axis.domain[1]);});
});
it('keeps bubble zero and a minimum upper bound of four with headroom for live peaks', () => {
  [[], [0], [1], [4], [5000]].forEach(values => {
    const axis = numericAxis(values, true);
    expect(axis.domain[0]).toBe(0);
    expect(axis.domain[1]).toBeGreaterThanOrEqual(4);
    if (values.length) expect(axis.domain[1]).toBeGreaterThan(Math.max(...values));
  });
});
it.each([false, true])('keeps high/negative live values and pause bridges inside the actual SVG plot (smooth=%s)', smooth => {
  const window = fermentationChartWindow('6h', now);
  const {container, rerender} = render(<BubbleChart activity={activity} timeWindow={window} smoothPressure={smooth}/>);
  const high = activity.map((row, i) => ({...row, bubbleCount: i * 1000, averagePressureDeltaPa: i % 2 ? -500 : 1000, startsNewSegment: i === 2}));
  rerender(<BubbleChart activity={high} timeWindow={window} smoothPressure={smooth}/>);
  const curves = container.querySelectorAll('path.recharts-line-curve[d]');
  expect(curves.length).toBeGreaterThan(2);
  curves.forEach(curve => {
    const group = curve.closest('[clip-path]')!;
    expect(group).not.toBeNull();
    const id = group.getAttribute('clip-path')!.slice(5, -1);
    const rect = container.querySelector(`[id="${id}"] rect`)!;
    const top = Number(rect.getAttribute('y'));
    const bottom = top + Number(rect.getAttribute('height'));
    const coordinates = curve.getAttribute('d')!.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/g)!.map(Number);
    for (let i = 1; i < coordinates.length; i += 2) {
      expect(coordinates[i]).toBeGreaterThanOrEqual(top);
      expect(coordinates[i]).toBeLessThanOrEqual(bottom);
    }
  });
  container.querySelectorAll('.recharts-line-dots').forEach(group => expect(group).toHaveAttribute('clip-path'));
});
it('does not turn a first-window marker into a later known pause', () => {
  const rows = chartRowsWithGaps([{timestamp: 1, segment: 0, value: 0, startsNewSegment: true}, {timestamp: 2, segment: 1, value: 0}]);
  expect(visualBridges(rows, 'value')[0].bridgeDescription).toContain('Unbekannter');
});

it('clips hover dots to the exact plot rectangle', () => {
  const {container} = render(<LineChart width={800} height={230}><XAxis type="number"/><YAxis/><ClippedActiveDot cx={5} cy={5} fill="blue"/></LineChart>);
  const circle = container.querySelector('circle[clip-path]')!;
  expect(circle).not.toBeNull();
  const clip = circle.getAttribute('clip-path')!.slice(5, -1);
  const rect = container.querySelector(`[id="${clip}"] rect`)!;
  expect(rect).not.toBeNull();
  expect(Number(rect.getAttribute('width'))).toBeLessThan(800);
  expect(Number(rect.getAttribute('height'))).toBeLessThan(230);
});
it('pads and clips negative/constant temperatures and Plato independently', () => {
  const measurements = readings.map((row, i) => ({...row, beerTemperatureC: -10, ambientTemperatureC: 40, plato: i * 50}));
  const {container} = render(<TemperatureChart measurements={measurements} timeWindow={fermentationChartWindow('6h', now)}/>);
  expect(container.querySelectorAll('path.recharts-line-curve[d]')).toHaveLength(3);
  container.querySelectorAll('path.recharts-line-curve[d]').forEach(curve => {
    const group = curve.closest('[clip-path]')!;
    const id = group.getAttribute('clip-path')!.slice(5, -1);
    const rect = container.querySelector(`[id="${id}"] rect`)!;
    const top = Number(rect.getAttribute('y'));
    const bottom = top + Number(rect.getAttribute('height'));
    const coordinates = curve.getAttribute('d')!.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
    for (let i = 1; i < coordinates.length; i += 2) {expect(coordinates[i]).toBeGreaterThan(top); expect(coordinates[i]).toBeLessThan(bottom);}
  });
});

it('maps a thirty-minute fermentation to the complete real SVG plot width on both X axes', () => {
  const start = now - 30 * 60_000;
  const brew: any = {id: 'brew', fermentationStartedAt: null};
  const guidance: any = {phases: {status: 'loaded', data: [{finishedBeerId: 'brew', state: 'FERMENTATION', startedAt: new Date(start).toISOString()}]}};
  const window = fermentationChartWindow('6h', now, fermentationStartTime(brew, guidance, now));
  const measurements = [start, now].map((time, i) => ({...readings[0], id: String(i), measuredAt: new Date(time).toISOString()}));
  const bubbles = [start, now].map((time, i) => ({...activity[0], sequence: i, windowSeconds: 1800, windowEndedAt: new Date(time).toISOString()}));
  const {container} = render(<><TemperatureChart measurements={measurements} timeWindow={window}/><BubbleChart activity={bubbles} timeWindow={window}/></>);
  container.querySelectorAll('path.recharts-line-curve[d]').forEach(curve => {
    const id = curve.closest('[clip-path]')!.getAttribute('clip-path')!.slice(5, -1);
    const rect = container.querySelector(`[id="${id}"] rect`)!;
    const left = Number(rect.getAttribute('x'));
    const right = left + Number(rect.getAttribute('width'));
    const numbers = curve.getAttribute('d')!.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
    expect(numbers[0]).toBeCloseTo(left, 1);
    expect(numbers[numbers.length - 2]).toBeCloseTo(right, 1);
  });
});

it.each([
  ['6h', 5], ['24h', 23], ['7d', 6 * 24], ['all', 30 * 24],
] as const)('connects sparse manual observations linearly in series colors for %s', (range, hours) => {
  for (const boundary of ['marker', 'missing', 'regular']) {
    const start = now - hours * 3_600_000;
    const measurements: FermentationMeasurement[] = [start, now].map((timestamp, index) => ({
      ...readings[0], id: String(index), measuredAt: new Date(timestamp).toISOString(), source: 'MANUAL' as const,
      beerTemperatureC: 20 - index, ambientTemperatureC: 18 - index, plato: 12 - index * 6,
      startsNewSegment: boundary === 'marker' && index === 1,
    }));
    if (boundary === 'missing') measurements.splice(1, 0, {
      ...measurements[0], id: 'empty', source: 'SENSOR', measuredAt: new Date((start + now) / 2).toISOString(),
      beerTemperatureC: undefined, ambientTemperatureC: undefined, plato: undefined,
    });
    const snapshot = JSON.stringify(measurements);
    const {container, unmount} = render(<TemperatureChart measurements={measurements} range={range} timeWindow={fermentationChartWindow(range, now, start)}/>);
    const paths = Array.from(container.querySelectorAll('path.recharts-line-curve[d]')).filter(path => path.getAttribute('d')!.includes('L'));
    expect(paths).toHaveLength(3);
    expect(container.querySelector('path.recharts-line-curve[stroke-dasharray]')).toBeNull();
    expect(Array.from(paths).map(path => path.getAttribute('stroke'))).toEqual([COLOR_SUCCESS, COLOR_INFO, COLOR_WARNING]);
    paths.forEach(path => {
      expect(path).not.toHaveAttribute('stroke-dasharray');
      expect(path.getAttribute('d')).toMatch(/^M[-\d.,]+L[-\d.,]+$/);
    });
    expect(container.querySelectorAll('.recharts-line-dots circle[r="3"]')).toHaveLength(6);
    expect(JSON.stringify(measurements)).toBe(snapshot);
    unmount();
  }
});

it('keeps connected manual points visible without markers or a time-gap threshold', () => {
  const measurements = readings.map(row => ({...row, source: 'MANUAL' as const}));
  const {container} = render(<TemperatureChart measurements={measurements} timeWindow={fermentationChartWindow('6h', now)}/>);
  expect(container.querySelectorAll('path.recharts-line-curve[d]')).toHaveLength(1);
  expect(container.querySelectorAll('.recharts-line-dots circle[r="3"]')).toHaveLength(3);
});

it('classifies consecutive endpoints per series across unrelated observations and segment markers', () => {
  const measurements: any[] = [
    {...readings[0], source: 'MANUAL', plato: 12},
    {...readings[1], startsNewSegment: true},
    {...readings[2], source: 'MANUAL', plato: 0},
    {...readings[2], source: 'SENSOR', beerTemperatureC: 19, startsNewSegment: true},
  ];
  const points = buildFermentationChartData(measurements);
  expect(points[2].sources).toEqual({beerTemperature: 'SENSOR', plato: 'MANUAL'});
  const rows = chartRowsWithGaps(points);
  expect(visualBridges(rows, 'plato')).toEqual([]);
  expect(visualBridges(rows, 'plato', 'manual').slice(0, 2).map(row => row.plato)).toEqual([12, 0]);
  expect(visualBridges(rows, 'beerTemperature', 'manual')).toEqual([]);
  expect(visualBridges(rows, 'beerTemperature').filter(row => row.bridgeDescription)).toHaveLength(4);
  const {container} = render(<TemperatureChart measurements={measurements} timeWindow={fermentationChartWindow('6h', now)}/>);
  expect(container.querySelectorAll('path.recharts-line-curve[stroke-dasharray="5 4"]')).toHaveLength(1);
  expect(Array.from(container.querySelectorAll('path.recharts-line-curve[d]:not([stroke-dasharray])')).filter(path => path.getAttribute('d')!.includes('L'))).toHaveLength(1);
});

it.each([
  ['MANUAL', 'SENSOR'], ['SENSOR', 'MANUAL'], ['SENSOR', 'SENSOR'], [undefined, undefined],
])('preserves interruption rendering for %s → %s', (from, to) => {
  const rows = [
    {timestamp: 1, value: 1, segment: 0, sources: {value: from}},
    {timestamp: 2, value: 2, segment: 1, sources: {value: to}, startsNewSegment: true},
  ] as any;
  expect(visualBridges(rows, 'value', 'manual')).toEqual([]);
  expect(visualBridges(rows, 'value')).toHaveLength(3);
});

it('keeps manual connections out of tooltips and adds no numeric values between observations', () => {
  const points = buildFermentationChartData([
    {...readings[0], source: 'MANUAL', plato: 12},
    {...readings[1], beerTemperatureC: 19},
    {...readings[2], source: 'MANUAL', plato: 6, startsNewSegment: true},
  ]);
  const rows = chartRowsWithGaps(points);
  const line = manualLine(rows, 'plato', 'plato', 'orange')!;
  expect(line.props).toMatchObject({tooltipType: 'none', legendType: 'none', activeDot: false, dot: false, type: 'linear', connectNulls: false});
  expect(line.props.data.filter((row: any) => typeof row.plato === 'number').map((row: any) => [row.timestamp, row.plato])).toEqual([[points[0].timestamp, 12], [points[2].timestamp, 6]]);
  expect(rows.find(row => row.timestamp === points[1].timestamp)).not.toHaveProperty('plato');
  rows.filter(row => row.chartGap).forEach(row => {
    expect(row).not.toHaveProperty('plato');
    expect(row).not.toHaveProperty('beerTemperature');
  });
});

it('decides each segment independently within a series that switches sources', () => {
  const rows = (['MANUAL', 'MANUAL', 'SENSOR', 'MANUAL', 'MANUAL'] as const).map((source, index) => ({
    timestamp: index, value: index, segment: index, startsNewSegment: index > 0, sources: {value: source},
  }));
  const endpoints = (kind: 'gap' | 'manual') => visualBridges(rows, 'value', kind)
    .filter(row => typeof row.value === 'number').map(row => row.timestamp);
  expect(endpoints('manual')).toEqual([0, 1, 3, 4]);
  expect(endpoints('gap')).toEqual([1, 2, 2, 3]);
});

it('connects irregular sensor temperatures across manual Plato rows without gray interruptions', () => {
  const measurements: FermentationMeasurement[] = [
    {...readings[0], ambientTemperatureC: 18},
    {...readings[1], beerTemperatureC: undefined, source: 'MANUAL', plato: 12, startsNewSegment: true},
    {...readings[2], ambientTemperatureC: 18},
  ];
  const {container} = render(<TemperatureChart measurements={measurements} timeWindow={fermentationChartWindow('6h', now)}/>);
  expect(container.querySelector('path.recharts-line-curve[stroke-dasharray]')).toBeNull();
  for (const color of [COLOR_SUCCESS, COLOR_INFO]) {
    expect(Array.from(container.querySelectorAll(`path.recharts-line-curve[stroke="${color}"][d]`)).some(path => path.getAttribute('d')?.includes('L'))).toBe(true);
  }
});

it.each(['pause', 'failure'])('keeps a confirmed sensor %s separate from manual Plato observations', () => {
  const measurements: FermentationMeasurement[] = [
    {...readings[0], source: 'MANUAL', plato: 12},
    {...readings[1], startsNewSegment: true},
    {...readings[2], source: 'MANUAL', plato: 6},
  ];
  const {container} = render(<TemperatureChart measurements={measurements} timeWindow={fermentationChartWindow('6h', now)}/>);
  expect(container.querySelectorAll('path.recharts-line-curve[stroke-dasharray="5 4"]')).toHaveLength(1);
  expect(Array.from(container.querySelectorAll(`path.recharts-line-curve[stroke="${COLOR_WARNING}"][d]`)).some(path => path.getAttribute('d')?.includes('L'))).toBe(true);
});


it('renders one labelled original wort marker in Alles and solid Plato between separated manual points', () => {
  const originalWort = {timestamp: now - 50 * 3_600_000, plato: 13};
  const measurements: FermentationMeasurement[] = [
    {...readings[0], measuredAt: new Date(originalWort.timestamp).toISOString(), source: 'MANUAL', plato: 12.9},
    {...readings[0], id: '3', measuredAt: new Date(now - 3_600_000).toISOString(), source: 'MANUAL', plato: 5},
    {...readings[0], id: '4', measuredAt: new Date(now - 60_000).toISOString(), startsNewSegment: true},
    {...readings[0], id: '5', measuredAt: new Date(now).toISOString(), source: 'MANUAL', plato: 2},
  ];
  const original = JSON.stringify(measurements);
  const {container} = render(<TemperatureChart measurements={measurements} originalWort={originalWort}/>);
  expect(screen.queryByText('Stammwürze')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', {name: 'Alles'}));
  expect(screen.getByText('Stammwürze')).toBeVisible();
  expect(container.querySelectorAll('.recharts-reference-dot')).toHaveLength(1);
  const points = buildFermentationChartData(measurements, originalWort);
  expect(points.filter(point => point.timestamp === originalWort.timestamp)).toEqual([expect.objectContaining({plato: 13, beerTemperature: 20, originalWort: true})]);
  const platoPaths = container.querySelectorAll(`path.recharts-line-curve[stroke="${COLOR_WARNING}"][d]`);
  expect(Array.from(platoPaths).some(path => path.getAttribute('d')?.includes('L'))).toBe(true);
  platoPaths.forEach(path => expect(path).not.toHaveAttribute('stroke-dasharray'));
  expect(JSON.stringify(measurements)).toBe(original);
});

it('plots an original wort anchor without requiring a measurement history', () => {
  render(<TemperatureChart measurements={[]} originalWort={{timestamp: now, plato: 13}} initialRange="all"/>);
  expect(screen.getByText('Stammwürze')).toBeVisible();
  expect(screen.queryByText(/Keine Diagrammdaten/)).not.toBeInTheDocument();
});
