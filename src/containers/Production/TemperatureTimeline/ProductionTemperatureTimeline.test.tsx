import React from 'react';
import {render, screen} from '@testing-library/react';
import {ProductionTemperatureTimeline} from './ProductionTemperatureTimeline';
import * as timelineModel from './temperatureTimelineModel';
import {clock, modernStatus, phase} from '../../../testUtils/processTimeline';
import {Beer} from '../../../model/Beer';

const mockChartMount = jest.fn();
const mockChartData = jest.fn();
afterEach(() => jest.restoreAllMocks());

jest.mock('recharts', () => {
    const React = require('react');
    const Container = ({children}: {children?: React.ReactNode}) => <div>{children}</div>;

    return {
        ResponsiveContainer: Container,
        LineChart: ({children, data}: {children?: React.ReactNode; data?: unknown}) => {
            mockChartData(data);
            React.useEffect(() => {mockChartMount();}, []);
            return <div>{children}</div>;
        },
        CartesianGrid: () => null,
        XAxis: () => null,
        YAxis: () => null,
        Tooltip: () => null,
        ReferenceArea: (props: any) => <div data-testid="phase-area" data-x1={props.x1} data-x2={props.x2} />,
        ReferenceLine: (props: Record<string, unknown>) => (
            <div
                data-testid="reference-line"
                data-stroke={String(props.stroke)}
                data-stroke-width={String(props.strokeWidth)}
                data-label={JSON.stringify(props.label)}
                data-x={String(props.x)}
            />
        ),
        Line: (props: Record<string, unknown>) => (
            <div
                data-testid={`temperature-line-${props.dataKey}`}
                data-type={String(props.type)}
                data-stroke={String(props.stroke)}
                data-stroke-width={String(props.strokeWidth)}
                data-stroke-opacity={props.strokeOpacity === undefined ? '' : String(props.strokeOpacity)}
                data-dot={String(props.dot)}
            />
        )
    };
});

describe('ProductionTemperatureTimeline', () => {
    it('places now on the process clock and keeps the latest real measurement unchanged', () => {
        const status = modernStatus({timeline: clock({processElapsedSeconds: 600})});
        const readings = [{elapsedTime: 120, processElapsedSeconds: 720, measurementSequence: 1, Temperature: 65, TargetTemperature: 65}];
        render(<ProductionTemperatureTimeline brewingStatus={status} measurements={readings} fallbackTemperature={0} displayNowSeconds={725} />);
        const marker = screen.getAllByTestId('reference-line').find(node => node.getAttribute('data-label')?.includes('Jetzt'));
        expect(marker).toHaveAttribute('data-x', '725');
        expect(mockChartData.mock.calls.at(-1)?.[0].at(-1)).toMatchObject({elapsedSeconds: 720, actualTemperature: 65});
    });

    it('updates overdue bands without rebuilding history, replacing points or remounting the chart', () => {
        mockChartMount.mockClear();
        const build = jest.spyOn(timelineModel, 'buildTemperatureTimelineModel');
        const status = modernStatus({timeline: clock({processElapsedSeconds: 0})});
        const measurements = [{elapsedTime: 0, processElapsedSeconds: 0, measurementSequence: 1, Temperature: 60, TargetTemperature: 65}];
        const beer = {fermentation: [
            {type: 'Einmaischen', temperature: 45, time: 0},
            {type: 'Rast 1', time: 20, temperature: 65},
            {type: 'Abmaischen', temperature: 78, time: 0},
        ], cookingTime: 60} as Beer;
        const currentStatus = {...status, currentStep: {...status.currentStep, index: 2}};
        const phases = [phase({stepIndex: 2})];
        const props = {selectedBeer: beer, brewingStatus: currentStatus, measurements, phases, fallbackTemperature: 0};
        const {rerender} = render(<ProductionTemperatureTimeline {...props} displayNowSeconds={0} />);
        const initialData = mockChartData.mock.calls.at(-1)?.[0];
        rerender(<ProductionTemperatureTimeline {...props} displayNowSeconds={400} />);
        expect(Number(screen.getAllByTestId('phase-area')[0].getAttribute('data-x2'))).toBeGreaterThan(400);
        expect(Number(screen.getAllByTestId('phase-area')[1].getAttribute('data-x1'))).toBeGreaterThan(400);
        expect(mockChartData.mock.calls.at(-1)?.[0]).toBe(initialData);
        expect(build).toHaveBeenCalledTimes(1);
        expect(mockChartMount).toHaveBeenCalledTimes(1);
        build.mockRestore();
    });
    it('reuses the history model and chart mount while only the local time cursor moves', () => {
        mockChartMount.mockClear();
        const build = jest.spyOn(timelineModel, 'buildTemperatureTimelineModel');
        const measurements = [{elapsedTime: 1, Temperature: 62, TargetTemperature: 63}];
        const {rerender} = render(<ProductionTemperatureTimeline measurements={measurements} fallbackTemperature={0} displayNowSeconds={1} />);
        rerender(<ProductionTemperatureTimeline measurements={measurements} fallbackTemperature={0} displayNowSeconds={2} />);
        rerender(<ProductionTemperatureTimeline measurements={measurements} fallbackTemperature={0} displayNowSeconds={3} />);
        expect(build).toHaveBeenCalledTimes(1);
        expect(mockChartMount).toHaveBeenCalledTimes(1);
        build.mockRestore();
    });
    it('renders distinct measurement and target curves without permanent dots', () => {
        render(
            <ProductionTemperatureTimeline
                measurements={[{elapsedTime: 1, Temperature: 62, TargetTemperature: 63}]}
                fallbackTemperature={0}
            />
        );

        const actualLine = screen.getByTestId('temperature-line-actualTemperature');
        const targetLine = screen.getByTestId('temperature-line-targetTemperature');

        expect(actualLine).toHaveAttribute('data-type', 'linear');
        expect(actualLine).toHaveAttribute('data-stroke', 'var(--color-warning)');
        expect(actualLine).toHaveAttribute('data-stroke-width', '2');
        expect(actualLine).toHaveAttribute('data-dot', 'false');
        expect(targetLine).toHaveAttribute('data-type', 'stepAfter');
        expect(targetLine).toHaveAttribute('data-stroke', 'var(--color-success)');
        expect(targetLine).toHaveAttribute('data-stroke-width', '1.5');
        expect(targetLine).toHaveAttribute('data-stroke-opacity', '0.8');
        expect(targetLine).toHaveAttribute('data-dot', 'false');
    });

    it('shows the compact color-coded legend and preserves the now marker', () => {
        render(
            <ProductionTemperatureTimeline
                measurements={[{elapsedTime: 1, Temperature: 62, TargetTemperature: 63}]}
                fallbackTemperature={0}
            />
        );

        expect(screen.getByText('Isttemperatur')).toHaveClass('temperatureTimeline__legendActual');
        expect(screen.getByText('Zieltemperatur')).toHaveClass('temperatureTimeline__legendTarget');
        expect(screen.queryByText('Isttemperatur, Zieltemperatur und Prozessschritte über den gesamten Brautag.')).not.toBeInTheDocument();

        const nowMarker = screen.getByTestId('reference-line');
        expect(nowMarker).toHaveAttribute('data-stroke', 'var(--accent)');
        expect(nowMarker).toHaveAttribute('data-stroke-width', '2');
        expect(nowMarker.getAttribute('data-label')).toContain('Jetzt');
    });
});
