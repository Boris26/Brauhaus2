import React from 'react';
import {fireEvent, render, screen, within} from '@testing-library/react';
import {SensorSetup, TemperatureSensorsSnapshot} from '../../../model/TemperatureSensors';
import {TemperatureSensorsRepository} from '../../../repositorys/TemperatureSensorsRepository';
import {TemperatureSensorSettings} from './TemperatureSensorSettings';

jest.mock('../../../repositorys/TemperatureSensorsRepository', () => ({
    TemperatureSensorsRepository: {configure: jest.fn(), start: jest.fn(), advance: jest.fn()},
}));

const repo = TemperatureSensorsRepository as jest.Mocked<typeof TemperatureSensorsRepository>;
const baseline: TemperatureSensorsSnapshot = {
    epoch: 'controller-a', revision: 1, canConfigure: true, setup: null,
    settings: {ambientEnabled: false, processSensorId: null, ambientSensorId: null, ambientIntervalSeconds: 30},
    process: {health: 'OK', current: 55, sensorId: '28-op', lastValidAt: '2026-12-03T10:00:00Z', readingIntervalSeconds: 10},
    ambient: {health: 'DISABLED', current: null, sensorId: null, lastValidAt: null, readingIntervalSeconds: 30},
};
const configured: TemperatureSensorsSnapshot = {...baseline, revision: 2,
    settings: {...baseline.settings, ambientEnabled: true, processSensorId: '28-op'},
    ambient: {...baseline.ambient, health: 'NOT_CONFIGURED'},
};
const setup: SensorSetup = {id: 'wizard', mode: 'PAIR', phase: 'WAIT_DISCONNECT', revision: 0,
    stableScans: 0, requiredScans: 3, ambient: null, process: null, issue: null};

beforeEach(() => jest.clearAllMocks());

it('enables optional measurement without guessing a role or treating an absent sensor as a start fault', async () => {
    repo.configure.mockResolvedValue(configured);
    render(<TemperatureSensorSettings snapshot={baseline} connected/>);
    const enabled = screen.getByRole('checkbox', {name: 'Umgebungssensor vorhanden'});
    expect(enabled).not.toBeChecked();
    fireEvent.click(enabled);
    expect(screen.getByText(/bisherige Prozesssensor 28-op/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: 'Sensorkonfiguration speichern'}));
    expect(repo.configure).toHaveBeenCalledWith(true, 30, '28-op');
    expect(await screen.findByText(/kann weiter gebraut und kalibriert werden/)).toBeInTheDocument();
    expect(screen.getByRole('button', {name: 'Sensorinitialisierung starten'})).toBeEnabled();
});

it('uses controller phases and confirms both displayed identities after reconnect', async () => {
    const started: TemperatureSensorsSnapshot = {...configured, revision: 3, canConfigure: false, setup};
    const scanning: TemperatureSensorsSnapshot = {...started, revision: 4, setup: {...setup, phase: 'SCAN_AMBIENT', revision: 1}};
    const review: TemperatureSensorsSnapshot = {...scanning, revision: 7, setup: {
        ...setup, phase: 'REVIEW', revision: 7,
        ambient: {sensorId: '28-air', current: 19, measuredAt: '2026-12-03T10:00:00Z'},
        process: {sensorId: '28-op', current: 55, measuredAt: '2026-12-03T10:00:00Z'},
    }};
    repo.start.mockResolvedValue(started);
    repo.advance.mockResolvedValueOnce(scanning).mockResolvedValueOnce({...review, revision: 8, setup: {
        ...review.setup!, phase: 'VERIFY', revision: 8,
    }});
    const {rerender} = render(<TemperatureSensorSettings snapshot={configured} connected/>);
    fireEvent.click(screen.getByRole('button', {name: 'Sensorinitialisierung starten'}));
    expect(repo.start).toHaveBeenCalledWith('PAIR');
    fireEvent.click(await screen.findByRole('button', {name: 'Prozesssensor ist abgezogen'}));
    expect(repo.advance).toHaveBeenCalledWith('wizard', 0, 'scan');
    expect(await screen.findByText(/0 von 3 stabilen Scans/)).toBeInTheDocument();
    rerender(<TemperatureSensorSettings snapshot={{...scanning, revision: 5, setup: {...scanning.setup!, issue: 'AMBIGUOUS'}}} connected/>);
    expect(screen.getByRole('alert')).toHaveTextContent('Mehrere mögliche Sensoren');
    rerender(<TemperatureSensorSettings snapshot={review} connected={false}/>);
    expect(screen.getByRole('button', {name: 'Zuordnung bestätigen'})).toBeDisabled();
    expect(screen.getByRole('button', {name: 'Initialisierung abbrechen'})).toBeEnabled();
    rerender(<TemperatureSensorSettings snapshot={review} connected/>);
    const wizard = screen.getByRole('region', {name: 'Sensorinitialisierung'});
    expect(within(wizard).getByText(/28-air.*19 °C/)).toBeInTheDocument();
    expect(within(wizard).getByText(/28-op.*55 °C/)).toBeInTheDocument();
    fireEvent.click(within(wizard).getByRole('button', {name: 'Zuordnung bestätigen'}));
    expect(repo.advance).toHaveBeenLastCalledWith('wizard', 7, 'confirm');
});

it('starts the single-sensor variant and can abort while keeping the saved association', async () => {
    const single: TemperatureSensorsSnapshot = {...baseline, revision: 3, canConfigure: false,
        setup: {...setup, mode: 'SINGLE', phase: 'WAIT_CONNECT'}};
    repo.start.mockResolvedValue(single);
    repo.advance.mockResolvedValue({...single, revision: 4, canConfigure: true,
        setup: {...single.setup!, phase: 'ABORTED'}});
    render(<TemperatureSensorSettings snapshot={baseline} connected/>);
    fireEvent.click(screen.getByRole('button', {name: 'Sensorinitialisierung starten'}));
    expect(repo.start).toHaveBeenCalledWith('SINGLE');
    expect(await screen.findByText(/Nur den vorgesehenen Prozesssensor/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: 'Initialisierung abbrechen'}));
    expect(repo.advance).toHaveBeenCalledWith('wizard', 0, 'abort');
    expect(await screen.findByText(/Die gespeicherten Rollen gelten weiter/)).toBeInTheDocument();
});
