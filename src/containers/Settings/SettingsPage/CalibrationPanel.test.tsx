import React from 'react';
import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {saveAs} from 'file-saver';
import {CalibrationOverview, CalibrationSession} from '../../../model/ThermalCalibration';
import {ThermalRepository} from '../../../repositorys/ThermalRepository';
import {CalibrationPanel} from './CalibrationPanel';

jest.mock('file-saver', () => ({saveAs: jest.fn()}));
jest.mock('recharts', () => ({...jest.requireActual('recharts'), ResponsiveContainer: () => null}));
jest.mock('../../../repositorys/ThermalRepository', () => ({
    ThermalRepository: {overview: jest.fn(), samples: jest.fn(), start: jest.fn(),
        stop: jest.fn(), export: jest.fn(), adoptProfile: jest.fn()},
}));

const repository = ThermalRepository as jest.Mocked<typeof ThermalRepository>;
const settings = {hysteresisWidth: 1, waterHeatingLead: 0, waterHoldingLead: 0, mashHeatingLead: 0,
    mashHoldingLead: 0, minimumOnSeconds: 0, minimumOffSeconds: 2};
const capabilities: CalibrationOverview['capabilities'] = {
    ready: true, waterLiters: [10, 30], targetTemperature: [35, 85], maxSeconds: [60, 7200], cycles: [2, 10],
    ambientTemperatureC: [-30, 65], temperatureControl: settings, agitatorModes: ['OFF', 'CONTINUOUS'],
    defaults: {targetTemperature: 60, cycles: 3, maxSeconds: 3600, agitatorMode: 'OFF'},
};
const row = {sequence: 1, measuredAt: '2026-12-03T10:00:10Z', processElapsedSeconds: 10, temperature: 44,
    targetTemperature: 60, gradient: null, sensorHealth: 'OK', thermalControl: {
        heaterRequested: true, heaterCommanded: true, heaterFeedback: null, switchOnTemperature: 59, switchOffTemperature: 60,
    }};
const session: CalibrationSession = {id: 'water-a', schemaVersion: 1, revision: 1, cursor: 1, phase: 'HEATING',
    reason: null, startedAt: '2026-12-03T10:00:00Z', endedAt: null, thermalCycles: [], events: [], analysis: [],
    parameters: {waterLiters: 20, targetTemperature: 60, cycles: 3, maxSeconds: 3600, ambientTemperatureC: -2,
        waterConfirmed: true, agitatorMode: 'OFF'}, lastSample: row};
const stopped = {...session, phase: 'ABORTED', reason: 'OPERATOR_DISCONNECTED', revision: 3};

beforeEach(() => {
    jest.resetAllMocks();
    repository.overview.mockResolvedValue({capabilities, session: null, sessions: []});
    repository.samples.mockResolvedValue({...session, measurements: [row]});
});

it('requires confirmation of the actual fill and submits the controller values', async () => {
    repository.start.mockResolvedValue(session);
    render(<CalibrationPanel socketId="operator"/>);
    const start = await screen.findByRole('button', {name: 'Kalibrierung starten'});
    fireEvent.change(screen.getByLabelText('Tatsächliche Wassermenge'), {target: {value: '20'}});
    fireEvent.change(screen.getByLabelText('Umgebungstemperatur (optional)'), {target: {value: '-2'}});
    expect(start).toBeDisabled();
    expect(screen.getByText('Bitte Wassermenge und Anwesenheit bestätigen.')).toBeVisible();
    fireEvent.click(screen.getByRole('checkbox', {name: /Wassermenge ist eingefüllt/}));
    fireEvent.click(start);
    expect(repository.start).toHaveBeenCalledWith(session.parameters, 'operator');
    expect(await screen.findByRole('button', {name: 'Kalibrierung abbrechen'})).toBeEnabled();
    expect(await screen.findByRole('region', {name: 'Messdaten und Auswertung'})).toContainElement(
        await screen.findByLabelText('Messkurven der Kalibrierung'));
    expect(screen.getByText('Eine Kalibrierung läuft bereits.')).toBeVisible();
});

it('explains an explicit controller block without guessing its cause or enabling start', async () => {
    repository.overview.mockResolvedValue({capabilities: {...capabilities, ready: false}, session: null, sessions: []});
    render(<CalibrationPanel socketId="operator"/>);
    const start = await screen.findByRole('button', {name: 'Kalibrierung starten'});
    fireEvent.change(screen.getByLabelText('Tatsächliche Wassermenge'), {target: {value: '20'}});
    fireEvent.click(screen.getByRole('checkbox', {name: /Wassermenge ist eingefüllt/}));
    expect(screen.getByText('Die Steuerung meldet derzeit keine Startfreigabe.')).toBeVisible();
    expect(start).toBeDisabled();
    expect(repository.start).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', {name: 'Messdaten und Auswertung'})).not.toBeInTheDocument();
});

it('reconciles an operator reconnect with the saved state and exports both original formats', async () => {
    repository.overview.mockResolvedValueOnce({capabilities, session, sessions: [session]});
    const {rerender} = render(<CalibrationPanel socketId="old" realtime={session}/>);
    expect(await screen.findByRole('button', {name: 'Kalibrierung abbrechen'})).toBeEnabled();
    const csv = new Blob(['sequence,temperature\n1,44'], {type: 'text/csv'});
    const json = new Blob(['{"schemaVersion":1}'], {type: 'application/json'});
    repository.export.mockResolvedValueOnce(csv).mockResolvedValueOnce(json).mockRejectedValueOnce(new Error('offline'));
    repository.overview.mockResolvedValue({capabilities, session: stopped, sessions: [stopped]});
    rerender(<CalibrationPanel socketId="new" realtime={stopped}/>);
    expect(await screen.findByText('Die Bedienerverbindung wurde getrennt.')).toBeInTheDocument();
    const download = screen.getByRole('button', {name: 'Messdaten exportieren'});
    fireEvent.click(download);
    await waitFor(() => expect(saveAs).toHaveBeenCalledWith(csv, 'kalibrierung-water-a.csv'));
    expect(repository.export).toHaveBeenCalledWith(session.id, 'csv');
    fireEvent.change(screen.getByLabelText('Exportformat'), {target: {value: 'json'}});
    fireEvent.click(download);
    await waitFor(() => expect(saveAs).toHaveBeenCalledWith(json, 'kalibrierung-water-a.json'));
    await waitFor(() => expect(download).toBeEnabled());
    fireEvent.click(download);
    expect(await screen.findByRole('alert')).toHaveTextContent('Messdaten konnten nicht heruntergeladen werden');
});

it('offers explicit abort and adoption for the matching session', async () => {
    repository.stop.mockResolvedValue({...stopped, reason: 'OPERATOR_STOP'});
    const profile = {...session, id: 'water-finished', phase: 'COMPLETED', revision: 4, thermalCycles: [
        {context: 'WATER_HEATING', valid: true, reason: null},
    ]};
    repository.overview.mockResolvedValue({capabilities, session, sessions: [profile]});
    repository.samples.mockImplementation(async id => ({...(id === profile.id ? profile : session), measurements: [row]}));
    repository.adoptProfile.mockResolvedValue();
    const approve = jest.spyOn(window, 'confirm').mockReturnValue(true);
    render(<CalibrationPanel socketId="operator"/>);
    fireEvent.click(await screen.findByRole('button', {name: 'Kalibrierung abbrechen'}));
    expect(repository.stop).toHaveBeenCalledWith(session.id);
    fireEvent.change(screen.getByLabelText('Gespeicherte Kalibrierung'), {target: {value: profile.id}});
    fireEvent.click(await screen.findByRole('button', {name: 'Kalibrierungsprofil übernehmen'}));
    expect(await screen.findByText('Profil übernommen.')).toBeInTheDocument();
    expect(repository.adoptProfile).toHaveBeenCalledWith(profile.id);
    approve.mockRestore();
});
