import React from 'react';
import {render} from '@testing-library/react';
import FermentationMeasurementsChart, {buildFermentationActionMarkers, buildFermentationChartData} from './FermentationMeasurementsChart';
import {relativeFermentationDomain} from '../../../../../utils/fermentationChartTime';
import {FermentationMeasurement} from '../../../../../model/Fermentation';

jest.mock('recharts', () => {
  const React = require('react');
  const Container = ({children}: {children?: React.ReactNode}) => React.createElement('div', null, children);
  return {
    ResponsiveContainer: Container,
    LineChart: jest.fn(Container),
    CartesianGrid: () => null,
    Legend: () => null,
    Line: jest.fn(() => null),
    ReferenceLine: () => null,
    Tooltip: () => null,
    XAxis: jest.fn(() => null),
    YAxis: () => null,
  };
});

const measurement = (id: string, measuredAt: string, beerTemperatureC = 18.1): FermentationMeasurement =>
  ({id, finishedBeerId: 'b', measuredAt, beerTemperatureC, source: 'SENSOR'});

describe('buildFermentationChartData', () => {
  it('renders manual and sensor values from the unified history and breaks long gaps', () => {
    const data = buildFermentationChartData([
      {...measurement('s', '2026-09-03T10:00:00Z'), ambientTemperatureC: 16.2},
      {...measurement('m', '2026-09-04T10:00:00Z', 18.4), plato: 4.2, source: 'MANUAL'},
      measurement('invalid', 'invalid', 99),
    ]);
    expect(data).toEqual([
      {timestamp: Date.parse('2026-09-03T10:00:00Z'), beerTemperature: 18.1, ambientTemperature: 16.2},
      {timestamp: Date.parse('2026-09-03T22:00:00Z')},
      {timestamp: Date.parse('2026-09-04T10:00:00Z'), beerTemperature: 18.4, plato: 4.2},
    ]);
  });

  it('marks only completed actions with a concrete backend timestamp', () => {
    const markers = buildFermentationActionMarkers([
      {actionId: 'done', status: 'COMPLETED', completedAt: '2026-09-11T10:22:00Z', sourceType: 'DRY_HOP', name: 'Mosaic', amount: 50, unit: 'GRAMS'},
      {actionId: 'future', status: 'PENDING', completedAt: '2026-09-12T10:22:00Z', sourceType: 'DRY_HOP'},
      {actionId: 'missing', status: 'COMPLETED', sourceType: 'DRY_HOP'},
    ] as any);
    expect(markers).toEqual([{actionId: 'done', timestamp: Date.parse('2026-09-11T10:22:00Z'), label: 'Mosaic 50 g'}]);
  });

  it('uses shared clock bounds, keeps zero, avoids breaks at the heartbeat interval and excludes future data', () => {
    const domain = relativeFermentationDomain('6h', Date.parse('2026-09-08T00:00:00Z'));
    const data = buildFermentationChartData([
      measurement('outside', '2026-09-07T17:59:59Z'), measurement('inside', '2026-09-07T18:00:00Z', 0),
      measurement('heartbeat', '2026-09-07T18:05:01Z'), measurement('future', '2026-09-08T00:00:01Z'),
    ], domain);
    expect(data.map(point => point.beerTemperature)).toEqual([0, 18.1]);
  });
});

describe('FermentationMeasurementsChart refresh rendering', () => {
  it('renders live points against an unchanged explicit domain and disables connection across nulls', () => {
    const first = measurement('m1', '2026-09-03T10:00:00Z');
    const measurements = [first];
    const actions: any[] = [];
    const domain = relativeFermentationDomain('6h', Date.parse('2026-09-03T11:00:00Z'));
    const {LineChart, Line, XAxis} = require('recharts') as Record<string, jest.Mock>;
    LineChart.mockImplementation(({children}: {children?: React.ReactNode}) => React.createElement('div', null, children));
    const {rerender} = render(React.createElement(FermentationMeasurementsChart, {measurements, actions, domain}));
    expect(LineChart.mock.calls[0][0].data).toHaveLength(1);
    rerender(React.createElement(FermentationMeasurementsChart, {measurements, actions, domain}));
    expect(LineChart).toHaveBeenCalledTimes(1);
    rerender(React.createElement(FermentationMeasurementsChart, {
      measurements: [...measurements, measurement('m2', '2026-09-03T10:05:00Z', 18.2)], actions, domain,
    }));
    expect(LineChart.mock.calls[1][0].data).toHaveLength(2);
    expect(XAxis.mock.calls.at(-1)?.[0]).toMatchObject({domain, allowDataOverflow: true});
    expect(Line.mock.calls.every(([props]) => props.connectNulls === false)).toBe(true);
  });
});
