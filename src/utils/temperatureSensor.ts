import {TemperatureSensorHealth, TemperatureSensorRealtimeState} from '../model/RealtimeControllerState';
import type {TemperatureSensorRole} from '../model/TemperatureSensors';

const healthMessages: Record<TemperatureSensorHealth, string> = {
    OK: 'Temperatursensor betriebsbereit',
    MISSING: 'Temperatursensor nicht verfügbar',
    STALE: 'Temperaturmessung nicht aktuell',
    INVALID_READING: 'Ungültiger Temperaturwert',
    MULTIPLE_SENSORS_FOUND: 'Mehrere Temperatursensoren erkannt',
    NOT_CONFIGURED: 'Temperatursensor nicht konfiguriert',
    DISABLED: 'Temperatursensor deaktiviert',
};

export const getTemperatureSensorHealthMessage = (health?: TemperatureSensorHealth): string =>
    health ? healthMessages[health] : 'Temperatursensorstatus wird ermittelt';

export const getTemperatureSensorMessage = (sensor?: TemperatureSensorRealtimeState): string =>
    getTemperatureSensorHealthMessage(sensor?.health);

export const isTemperatureSensorReady = (sensor: TemperatureSensorRealtimeState | undefined, socketConnected: boolean | undefined): sensor is TemperatureSensorRealtimeState & {current: number} =>
    socketConnected === true && sensor?.health === 'OK' && typeof sensor.current === 'number' && Number.isFinite(sensor.current);

export const formatTemperature = (current: number | null | undefined): string =>
    current === null || current === undefined || !Number.isFinite(current)
        ? '-- °C'
        : `${current.toLocaleString('de-DE', {maximumFractionDigits: 1})} °C`;

export const ambientReadingText = (ambient: TemperatureSensorRole): string =>
    ambient.health === 'OK' && ambient.current != null
        ? `Automatische Umgebungsmessung ${formatTemperature(ambient.current)}`
        : getTemperatureSensorHealthMessage(ambient.health).replace(/^Temperatursensor/, 'Umgebungssensor');
