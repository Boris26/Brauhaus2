import React from 'react';
import {UiMode} from '../../../enums/eUiMode';
import {getUiMode} from '../../../utils/uiMode';
import {TemperatureSensorRealtimeState} from '../../../model/RealtimeControllerState';
import {getTemperatureSensorMessage} from '../../../utils/temperatureSensor';
import {SettingsFieldGroup} from '../components/SettingsSection';

export function AppearanceSettings({temperatureUnit, changeUnit, changeMode}: {
    temperatureUnit: 'celsius' | 'fahrenheit';
    changeUnit: React.ChangeEventHandler<HTMLSelectElement>;
    changeMode: (mode: UiMode) => void;
}) {
    return <>
        <div className="setting-block">
            <div className="setting-label-group">
                <span className="setting-label">UI-Modus</span>
                <span className="setting-description">Desktop bietet die vollständige Verwaltung, Brausteuerung konzentriert sich auf den laufenden Sud.</span>
            </div>
            <div className="settings-segmented" aria-label="UI-Modus">
                <button className={getUiMode() === UiMode.DESKTOP ? 'active' : ''} type="button" aria-pressed={getUiMode() === UiMode.DESKTOP} onClick={() => changeMode(UiMode.DESKTOP)}>Desktop</button>
                <button className={getUiMode() === UiMode.CONTROLLER ? 'active' : ''} type="button" aria-pressed={getUiMode() === UiMode.CONTROLLER} onClick={() => changeMode(UiMode.CONTROLLER)}>Brausteuerung</button>
            </div>
        </div>
        <div className="setting-row">
            <div className="setting-label-group">
                <label htmlFor="temperature-unit">Temperatureinheit</label>
                <span className="setting-description">Einheit für angezeigte Messwerte.</span>
            </div>
            <select id="temperature-unit" className="settings-select" value={temperatureUnit} onChange={changeUnit}>
                <option value="celsius">Celsius °C</option>
                <option value="fahrenheit">Fahrenheit °F</option>
            </select>
        </div>
    </>;
}

export function SystemDiagnostics({socketConnected, temperatureSensor, autoConnect, changeAutoConnect}: {
    socketConnected?: boolean; temperatureSensor?: TemperatureSensorRealtimeState; autoConnect: boolean;
    changeAutoConnect: React.ChangeEventHandler<HTMLInputElement>;
}) {
    return <>
        <SettingsFieldGroup title="Live-Diagnose">
            <dl className="settings-metrics">
                <div><dt>Verbindung</dt><dd>{socketConnected ? 'Verbunden' : 'Nicht aktiv'}</dd></div>
                <div><dt>Temperatursensor</dt><dd>{socketConnected ? getTemperatureSensorMessage(temperatureSensor) : 'Controllerverbindung nicht aktiv'}</dd></div>
                <div><dt>Sensor-ID</dt><dd>{temperatureSensor?.sensorId ?? 'Nicht verfügbar'}</dd></div>
            </dl>
        </SettingsFieldGroup>
        <div className="setting-row">
            <div className="setting-label-group">
                <label htmlFor="autoconnect">Automatisch verbinden</label>
                <span className="setting-description">Verbindung beim Start herstellen.</span>
            </div>
            <label className="settings-toggle">
                <input id="autoconnect" type="checkbox" checked={autoConnect} onChange={changeAutoConnect} />
                <span aria-hidden="true"></span>
            </label>
        </div>
    </>;
}

export function DeveloperSettings({debug, setDebug}: {debug: boolean; setDebug: (enabled: boolean) => void}) {
    return (
    <div className="setting-row">
        <div className="setting-label-group">
            <label htmlFor="debug-mode">Debug-Modus</label>
            <span className="setting-description">Zeigt zusätzliche Funktionen für Entwicklung und Tests.</span>
        </div>
        <label className="settings-toggle">
            <input id="debug-mode" type="checkbox" checked={debug} onChange={(event) => setDebug(event.target.checked)} />
            <span aria-hidden="true"></span>
        </label>
    </div>
    );
}

export function NotificationSettings({notificationsEnabled, changeNotifications, pushSubscribed, pushSupported,
    pushLoading, pushPermission, permissionLabel, pushError, togglePush, testPush}: {
    notificationsEnabled: boolean;
    changeNotifications: React.ChangeEventHandler<HTMLInputElement>;
    pushSubscribed: boolean; pushSupported: boolean; pushLoading: boolean;
    pushPermission: NotificationPermission; permissionLabel: string; pushError: string | null;
    togglePush: () => void; testPush: () => void;
}) {
    return <>
        <div className="setting-row">
            <div className="setting-label-group">
                <label htmlFor="notifications">Systemmeldungen</label>
                <span className="setting-description">Hinweise direkt in der Statusleiste anzeigen.</span>
            </div>
            <label className="settings-toggle">
                <input id="notifications" type="checkbox" checked={notificationsEnabled} onChange={changeNotifications} />
                <span aria-hidden="true"></span>
            </label>
        </div>

        <div className="push-section">
            <div className="push-heading">
                <div>
                    <h3>Push-Benachrichtigungen</h3>
                    <p>Informiert dich, wenn der Brauvorgang eine Bestätigung benötigt.</p>
                </div>
                <span className={`push-state ${pushSubscribed ? 'active' : ''}`}><i aria-hidden="true"></i>{pushSubscribed ? 'Aktiv' : 'Inaktiv'}</span>
            </div>
            <dl className="push-status-list">
                <div><dt>Browser</dt><dd>{pushSupported ? 'Unterstützt' : 'Nicht unterstützt'}</dd></div>
                <div><dt>Berechtigung</dt><dd>{permissionLabel}</dd></div>
                <div><dt>Subscription</dt><dd>{pushSubscribed ? 'Verbunden' : 'Nicht verbunden'}</dd></div>
            </dl>
            {pushPermission === 'denied' && <p className="settings-warning">Die Berechtigung ist blockiert. Bitte Push in den Browser- oder App-Einstellungen wieder erlauben.</p>}
            {pushError && <p className="settings-error" role="alert">{pushError}</p>}
            <div className="settings-actions">
                <button className="settings-primary" type="button" onClick={togglePush} disabled={!pushSupported || pushLoading || pushPermission === 'denied'}>
                    {pushSubscribed ? 'Push-Benachrichtigungen deaktivieren' : 'Push-Benachrichtigungen aktivieren'}
                </button>
                <button className="settings-secondary" type="button" onClick={testPush} disabled={!pushSubscribed || pushLoading}>Testnachricht senden</button>
            </div>
        </div>
    </>;
}
