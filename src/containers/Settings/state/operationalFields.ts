import type {OperationalSettingsSection} from '../../../model/OperationalSettings';

export const operationalFields = {
    waterFilling: [
        {key: 'pulsesPerLiter', label: 'Impulse pro Liter', unit: 'Impulse/L', step: 1, help: 'Kalibrierwert des Durchflusssensors.', positive: true},
        {key: 'sensorStartDelaySeconds', label: 'Startverzögerung Impulszählung', unit: 's', step: 0.1, help: 'Wartezeit nach dem Öffnen des Wasserventils. Verhindert, dass Schaltimpulse als Wassermenge gezählt werden.'},
    ],
    audio: [
        {key: 'confirmationRepeatSeconds', label: 'Bestätigung wiederholen alle', unit: 's', step: 1, help: 'Intervall für notwendige Benutzerbestätigungen.', positive: true},
        {key: 'alarmRepeatSeconds', label: 'Alarm wiederholen alle', unit: 's', step: 1, help: 'Intervall für wiederholte Alarmtöne.', positive: true},
    ],
    heaterSafety: [
        {key: 'offGracePeriodSeconds', label: 'Nachlaufzeit nach Heizung AUS', unit: 's', step: 1, help: 'In dieser Zeit gilt ein Temperaturanstieg durch Restwärme als normal.'},
        {key: 'maxOffTemperatureRise', label: 'Erlaubter Temperaturanstieg', unit: '°C', step: 0.1, help: 'Grenze gegenüber der Temperatur beim Abschalten der Heizung.', positive: true},
        {key: 'riseObservationWindowSeconds', label: 'Beobachtungszeit', unit: 's', step: 1, help: 'Ein weiterer Anstieg muss über diese Zeit bestätigt sein, bevor ein Safety-Alarm ausgelöst wird.', positive: true},
    ],
    processSafety: [
        {key: 'heatingTimeoutMinutes', label: 'Maximale Aufheizzeit', unit: 'min', step: 1, help: 'Zeit zum Erreichen der Zieltemperatur. 0 deaktiviert das Timeout.'},
        {key: 'confirmationTimeoutMinutes', label: 'Maximale Wartezeit auf Bestätigung', unit: 'min', step: 1, help: 'Zeit für notwendige Bestätigungen. 0 bedeutet keine Zeitbegrenzung.'},
    ],
} satisfies Record<Exclude<OperationalSettingsSection, 'temperatureControl'>, {
    key: string; label: string; unit: string; step: number; help: string; positive?: boolean;
}[]>;

export function invalidOperationalNumber(section: OperationalSettingsSection, key: string, value: number) {
    if (!Number.isFinite(value)) return true;
    if (section === 'temperatureControl') {
        if (key === 'hysteresisWidth') return value <= 0 || value > 5;
        if (key.endsWith('Lead')) return value < 0 || value > 3;
        if (key === 'minimumOnSeconds' || key === 'minimumOffSeconds') return value < 0 || value > 60;
        return false;
    }
    const field = operationalFields[section].find(field => field.key === key);
    return field !== undefined && ('positive' in field ? value <= 0 : value < 0);
}
