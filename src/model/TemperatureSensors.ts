import type {TemperatureSensorRealtimeState} from './RealtimeControllerState';

export interface TemperatureSensorRole extends TemperatureSensorRealtimeState {
    lastValidAt: string | null;
    readingIntervalSeconds: number;
}

export interface TemperatureSensorSettings {
    ambientEnabled: boolean;
    processSensorId: string | null;
    ambientSensorId: string | null;
    ambientIntervalSeconds: number;
}

export type SensorSetupMode = 'SINGLE' | 'PAIR' | 'PROCESS' | 'AMBIENT';
export type SensorSetupPhase = 'WAIT_DISCONNECT' | 'SCAN_AMBIENT' | 'WAIT_CONNECT' | 'SCAN_PROCESS'
    | 'REVIEW' | 'VERIFY' | 'COMPLETED' | 'ABORTED' | 'ERROR';

export interface SensorCandidate {
    sensorId: string;
    current: number;
    measuredAt: string;
}

export interface SensorSetup {
    id: string;
    mode: SensorSetupMode;
    phase: SensorSetupPhase;
    revision: number;
    stableScans: number;
    requiredScans: number;
    process: SensorCandidate | null;
    ambient: SensorCandidate | null;
    issue: string | null;
}

export interface TemperatureSensorsSnapshot {
    epoch: string;
    revision: number;
    settings: TemperatureSensorSettings;
    process: TemperatureSensorRole;
    ambient: TemperatureSensorRole;
    setup: SensorSetup | null;
    canConfigure: boolean;
}

export const sensorSetupActive = (setup?: SensorSetup | null): setup is SensorSetup & {
    phase: Exclude<SensorSetupPhase, 'COMPLETED' | 'ABORTED' | 'ERROR'>;
} =>
    Boolean(setup && !['COMPLETED', 'ABORTED', 'ERROR'].includes(setup.phase));

export const isTemperatureSensorsSnapshot = (value: unknown): value is TemperatureSensorsSnapshot => {
    const snapshot = value as Partial<TemperatureSensorsSnapshot> | undefined;
    return !!snapshot && typeof snapshot.epoch === 'string' && Number.isSafeInteger(snapshot.revision)
        && typeof snapshot.settings?.ambientEnabled === 'boolean' && typeof snapshot.canConfigure === 'boolean'
        && !!snapshot.process && !!snapshot.ambient && (snapshot.setup === null || typeof snapshot.setup?.id === 'string');
};

export interface AmbientThermalContext {
    ambientTemperatureC?: number | null;
    ambientSource?: 'MANUAL' | 'SENSOR' | null;
    ambientMeasuredAt?: string | null;
    ambientValidity?: 'VALID' | 'UNKNOWN';
    ambientSensorId?: string | null;
    ambientSensorHealth?: TemperatureSensorRealtimeState['health'] | null;
}
