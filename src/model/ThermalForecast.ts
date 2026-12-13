import {BrewingData} from './BrewingData';

export interface BrewForecastRequest {
    recipe: BrewingData;
    startTemperature: number | null;
    mashStartTemperature?: number;
    waterLiters?: number;
    maltKg?: number;
    agitatorState?: 'ON' | 'OFF';
    agitatorSpeed?: number;
}

interface ForecastEstimate {
    seconds?: number | null;
    source?: string;
    quality?: string;
    lowerSeconds?: number | null;
    upperSeconds?: number | null;
    sampleCount?: number | null;
    reason?: string | null;
}

export interface BrewForecast {
    modelVersion: number;
    calculatedAt: string;
    knownSeconds: number;
    totalSeconds: number | null;
    unknownPhases: string[];
    phases: (ForecastEstimate & {name: string; stepId?: string; kind: 'HEATING' | 'FIXED' | 'MANUAL'})[];
}

export interface ForecastComparison {
    phaseSequence: number;
    stepName?: string;
    original: ForecastEstimate;
    actualSeconds?: number | null;
    errorSeconds?: number | null;
}

export interface LiveThermalForecast extends ForecastEstimate, Partial<ForecastComparison> {
    modelVersion: number;
    phaseSequence: number;
    calculatedAt: string;
    remainingSeconds: number | null;
    originalEndSeconds?: number | null;
    currentEndSeconds?: number | null;
    originalEndAt?: string | null;
    currentEndAt?: string | null;
    deviationSeconds?: number | null;
}

export interface ThermalModelStatus {
    schemaVersion: number;
    rampSegmentsByContext: Record<string, number>;
    profiles: {id: string; observedAt: string; parameters: {waterLiters: number; targetTemperature: number};
        quality: {samples: number; rampSegments: number; validCycles: number; invalidCycles: number}}[];
    comparedPhases: number;
    meanAbsoluteErrorSeconds: number | null;
}
