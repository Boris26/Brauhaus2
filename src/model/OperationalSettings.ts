export interface WaterFillingSettings {
    pulsesPerLiter: number;
    sensorStartDelaySeconds: number;
}

export interface AudioSettings {
    enabled: boolean;
    confirmationRepeatSeconds: number;
    alarmRepeatSeconds: number;
}

export interface ProcessSafetySettings {
    heatingTimeoutMinutes: number;
    confirmationTimeoutMinutes: number;
}

export interface HeaterSafetySettings {
    offGracePeriodSeconds: number;
    maxOffTemperatureRise: number;
    riseObservationWindowSeconds: number;
}

export interface TemperatureControlSettings {
    hysteresisWidth: number;
    waterHeatingLead: number;
    waterHoldingLead: number;
    mashHeatingLead: number;
    mashHoldingLead: number;
    minimumOnSeconds: number;
    minimumOffSeconds: number;
    shadowEnabled?: boolean;
    adaptiveEnabled?: boolean;
    maximumAdaptiveLead?: number;
}

export interface OperationalSettings {
    waterFilling: WaterFillingSettings;
    audio: AudioSettings;
    processSafety: ProcessSafetySettings;
    heaterSafety: HeaterSafetySettings;
    temperatureControl?: TemperatureControlSettings;
    temperatureControlDefaults?: TemperatureControlSettings;
}

export type OperationalSettingsSection = Exclude<keyof OperationalSettings, 'temperatureControlDefaults'>;

export interface TemperatureLearningStatus {
    validCycles: Record<string, number>;
    resetAt: string | null;
    durable: boolean;
}
