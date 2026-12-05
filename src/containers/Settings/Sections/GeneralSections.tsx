import React from 'react';
import {UiMode} from '../../../enums/eUiMode';
import {getUiMode} from '../../../utils/uiMode';
import {TemperatureSensorRealtimeState} from '../../../model/RealtimeControllerState';
import {getTemperatureSensorMessage} from '../../../utils/temperatureSensor';
import type {PushFeedback, PushSubscriptionState} from '../state/pushFeedback';
import {SettingsActionBar, SettingsCard, SettingsFieldGroup} from '../components/SettingsSection';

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

const subscriptionLabels: Record<PushSubscriptionState, string> = {
    subscribed: 'Vorhanden',
    unsubscribed: 'Kein Abonnement',
    checking: 'Wird geprüft…',
    unknown: 'Nicht ermittelt',
};

export function NotificationSettings({notificationsEnabled, changeNotifications, pushSubscription, pushSupported,
    pushLoading, pushPermission, permissionLabel, pushError, togglePush, testPush, refreshPush}: {
    notificationsEnabled: boolean;
    changeNotifications: React.ChangeEventHandler<HTMLInputElement>;
    pushSubscription: PushSubscriptionState; pushSupported: boolean; pushLoading: boolean;
    pushPermission: NotificationPermission; permissionLabel: string; pushError: PushFeedback | null;
    togglePush: () => void; testPush: () => void; refreshPush: () => void;
}) {
    const subscribed = pushSubscription === 'subscribed';
    const knownSubscription = subscribed || pushSubscription === 'unsubscribed';
    const canToggle = pushSupported && knownSubscription && !pushLoading && (subscribed || pushPermission !== 'denied');
    const canTest = pushSupported && subscribed && pushPermission === 'granted' && !pushLoading;
    return <div className="settings-cards-pair settings-notification-layout">
        <SettingsCard title="Systemmeldungen">
            <div className="setting-row">
                <div className="setting-label-group">
                    <label htmlFor="notifications">In der Statusleiste anzeigen</label>
                    <span className="setting-description">Hinweise der Brausteuerung im Browser einblenden.</span>
                </div>
                <label className="settings-toggle">
                    <input id="notifications" type="checkbox" checked={notificationsEnabled} onChange={changeNotifications} />
                    <span aria-hidden="true"></span>
                </label>
            </div>
        </SettingsCard>
        <SettingsCard title="Push-Benachrichtigungen">
            <p className="settings-card-description">Informiert dich, wenn der Brauvorgang eine Bestätigung benötigt.</p>
            <dl className="settings-facts">
                <div><dt>Browser-Unterstützung</dt><dd>{pushSupported ? 'Unterstützt' : 'Nicht unterstützt'}</dd></div>
                <div><dt>Browser-Berechtigung</dt><dd>{pushSupported ? permissionLabel : 'Nicht verfügbar'}</dd></div>
                <div><dt>Browser-Abonnement</dt><dd>{pushSupported ? subscriptionLabels[pushSubscription] : 'Nicht verfügbar'}</dd></div>
            </dl>
            {pushSupported && pushPermission === 'denied' && <p className="settings-warning">Die Berechtigung ist blockiert. Bitte Push in den Browser- oder App-Einstellungen wieder erlauben.</p>}
            {pushError && <>
                <p className="settings-error" role="alert">{pushError.message}</p>
                {pushError.details && <details className="settings-diagnostic-details">
                    <summary>Technische Details</summary>
                    <p>{pushError.details}</p>
                </details>}
            </>}
            <SettingsActionBar>
                <button className="settings-primary" type="button" onClick={togglePush} disabled={!canToggle}>
                    {subscribed ? 'Push-Benachrichtigungen deaktivieren' : 'Push-Benachrichtigungen aktivieren'}
                </button>
                <button className="settings-secondary" type="button" onClick={testPush} disabled={!canTest}>Testnachricht senden</button>
                {pushSupported && pushSubscription === 'unknown' && <button className="settings-secondary" type="button"
                    onClick={refreshPush} disabled={pushLoading}>Abonnement erneut prüfen</button>}
            </SettingsActionBar>
        </SettingsCard>
    </div>;
}
