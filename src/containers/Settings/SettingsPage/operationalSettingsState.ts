import {OperationalSettings, OperationalSettingsSection} from '../../../model/OperationalSettings';

export type OperationalDraft = Record<string, string | boolean>;
export type OperationalDrafts = Partial<Record<OperationalSettingsSection, OperationalDraft>>;
export type OperationalFailure = 'unavailable' | 'error';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const hasNumbers = (value: unknown, keys: string[]) => isRecord(value) && keys.every(key => typeof value[key] === 'number' && Number.isFinite(value[key]));

export type OperationalInvalid = Partial<Record<OperationalSettingsSection, true>>;
export interface NormalizedOperationalSettings {
    settings: Partial<OperationalSettings>;
    /** Sections that were delivered but are incomplete/invalid, or required sections that are missing. */
    invalid: OperationalInvalid;
}

const thermalKeys = ['hysteresisWidth', 'waterHeatingLead', 'waterHoldingLead', 'mashHeatingLead', 'mashHoldingLead', 'minimumOnSeconds', 'minimumOffSeconds'];
const optionalBoolean = (value: unknown) => value === undefined || typeof value === 'boolean';
const validThermal = (value: unknown) => hasNumbers(value, thermalKeys)
    && optionalBoolean((value as any).shadowEnabled) && optionalBoolean((value as any).adaptiveEnabled)
    && ((value as any).maximumAdaptiveLead === undefined || Number.isFinite((value as any).maximumAdaptiveLead));

/**
 * Keeps only valid sections. waterFilling, audio, processSafety and heaterSafety are part of the confirmed
 * controller contract; temperatureControl (and its adaptive fields) are additive, so only their absence means
 * "not supported" - a present but malformed section is an invalid response.
 */
export const normalizeOperationalSettings = (raw: unknown): NormalizedOperationalSettings | null => {
    if (!isRecord(raw)) return null;
    const settings: Partial<OperationalSettings> = {};
    const invalid: OperationalInvalid = {};
    const take = <S extends OperationalSettingsSection>(section: S, valid: boolean, optional = false) => {
        if (valid) settings[section] = raw[section] as OperationalSettings[S];
        else if (!(optional && (raw[section] === undefined || raw[section] === null))) invalid[section] = true;
    };
    take('waterFilling', hasNumbers(raw.waterFilling, ['pulsesPerLiter', 'sensorStartDelaySeconds']));
    take('audio', hasNumbers(raw.audio, ['confirmationRepeatSeconds', 'alarmRepeatSeconds']) && typeof (raw.audio as any).enabled === 'boolean');
    take('processSafety', hasNumbers(raw.processSafety, ['heatingTimeoutMinutes', 'confirmationTimeoutMinutes']));
    take('heaterSafety', hasNumbers(raw.heaterSafety, ['offGracePeriodSeconds', 'maxOffTemperatureRise', 'riseObservationWindowSeconds']));
    take('temperatureControl', validThermal(raw.temperatureControl), true);
    if (validThermal(raw.temperatureControlDefaults)) settings.temperatureControlDefaults = raw.temperatureControlDefaults as OperationalSettings['temperatureControlDefaults'];
    return {settings, invalid};
};

export const thermalDraft = (settings: object | undefined): OperationalDraft =>
    Object.fromEntries(Object.entries(settings ?? {}).map(([field, value]) => [field, typeof value === 'boolean' ? value : String(value)]));

const stringify = thermalDraft;

export const createOperationalDrafts = (settings: Partial<OperationalSettings>): OperationalDrafts => {
    const drafts: OperationalDrafts = {};
    if (settings.waterFilling) drafts.waterFilling = stringify(settings.waterFilling);
    if (settings.audio) drafts.audio = stringify(settings.audio);
    if (settings.processSafety) drafts.processSafety = stringify(settings.processSafety);
    if (settings.heaterSafety) drafts.heaterSafety = stringify(settings.heaterSafety);
    if (settings.temperatureControl) drafts.temperatureControl = thermalDraft(settings.temperatureControl);
    return drafts;
};

/** Sections whose draft differs from the values last confirmed by the controller. */
export const dirtySections = (settings: Partial<OperationalSettings> | undefined, drafts: OperationalDrafts | undefined): OperationalSettingsSection[] => {
    if (!settings || !drafts) return [];
    const baseline = createOperationalDrafts(settings);
    return (Object.keys(baseline) as OperationalSettingsSection[]).filter(section => drafts[section] && JSON.stringify(drafts[section]) !== JSON.stringify(baseline[section]));
};

const GATEWAY_STATUSES = [502, 503, 504];

/**
 * - unavailable: no HTTP response (network/timeout) or a reverse-proxy gateway status (502/503/504) -
 *   the controller behind the proxy cannot be reached.
 * - error: the controller (or proxy) answered with another HTTP status, or the answer was invalid.
 * Missing routes (404/501) are not interpreted as "unsupported": GET /Settings is part of the confirmed contract.
 */
export const classifyLoadFailure = (error: any): OperationalFailure => {
    if (error instanceof InvalidResponseError) return 'error';
    const status = error?.response?.status;
    if (typeof status !== 'number') return 'unavailable';
    return GATEWAY_STATUSES.includes(status) ? 'unavailable' : 'error';
};

export class InvalidResponseError extends Error {}
