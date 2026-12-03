import {TemperatureControlSettings} from './OperationalSettings';
import type {AmbientThermalContext} from './TemperatureSensors';

export const calibrationTerminal = (phase: string) => ['COMPLETED', 'ABORTED', 'ERROR'].includes(phase);

export interface CalibrationParameters {
    waterLiters: number;
    targetTemperature: number;
    ambientTemperatureC: number | null;
    cycles: number;
    maxSeconds: number;
    agitatorMode: 'OFF' | 'CONTINUOUS';
    waterConfirmed: boolean;
}

export interface CalibrationSample {
    sequence: number;
    measuredAt: string;
    processElapsedSeconds: number;
    temperature: number | null;
    targetTemperature: number;
    gradient: number | null;
    sensorHealth: string;
    thermalControl: AmbientThermalContext & {
        heaterRequested: boolean;
        heaterCommanded: boolean;
        heaterFeedback: boolean | null;
        switchOnTemperature: number;
        switchOffTemperature: number;
    };
}

export interface CalibrationSession extends AmbientThermalContext {
    id: string;
    schemaVersion: 1;
    revision: number;
    cursor: number;
    phase: string;
    reason: string | null;
    startedAt: string;
    endedAt: string | null;
    parameters: CalibrationParameters;
    lastSample: CalibrationSample | null;
    events: {phase: string; elapsedSeconds?: number}[];
    thermalCycles: {context: string; valid: boolean; reason: string | null; overrun?: number; peakTemperature?: number}[];
    analysis: {context: string; validCycles: number; invalidCycles: number; staticLead: number; suggestedLead: number | null}[];
}

export interface CalibrationOverview {
    capabilities: {
        ready: boolean;
        waterLiters: [number, number] | null;
        targetTemperature: [number, number];
        maxSeconds: [number, number];
        cycles: [number, number];
        ambientTemperatureC: [number, number];
        agitatorModes: CalibrationParameters['agitatorMode'][];
        temperatureControl: TemperatureControlSettings;
        defaults: Pick<CalibrationParameters, 'targetTemperature' | 'cycles' | 'maxSeconds' | 'agitatorMode'>;
    };
    session: CalibrationSession | null;
    sessions: CalibrationSession[];
}

export const isCalibrationSession = (value: unknown): value is CalibrationSession => {
    const session = value as Partial<CalibrationSession> | undefined;
    return session?.schemaVersion === 1 && typeof session.id === 'string'
        && typeof session.revision === 'number' && typeof session.cursor === 'number'
        && typeof session.phase === 'string' && Array.isArray(session.events)
        && Array.isArray(session.thermalCycles) && Array.isArray(session.analysis);
};
