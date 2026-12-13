import React, {useEffect, useState} from 'react';
import {SensorCandidate, SensorSetupMode, TemperatureSensorRole, TemperatureSensorsSnapshot, sensorSetupActive} from '../../../model/TemperatureSensors';
import {TemperatureSensorsRepository} from '../../../repositorys/TemperatureSensorsRepository';
import {formatTemperature, getTemperatureSensorHealthMessage} from '../../../utils/temperatureSensor';
import {SettingsActionBar, SettingsCard} from '../components/SettingsSection';
import {SettingsNumberField} from '../components/SettingsNumberField/SettingsNumberField';

const problems: Record<string, string> = {
    AMBIGUOUS: 'Mehrere mögliche Sensoren erkannt. Prüfe, welche Sensoren angeschlossen sind.',
    NO_SENSOR: 'Die erwartete Anzahl an Sensoren wurde noch nicht gefunden.',
    WRONG_SENSOR: 'Die gefundenen IDs passen nicht zum ausgewählten Sensortausch.',
    INVALID_READING: 'Mindestens eine Sensorablesung ist ungültig.',
    UNSTABLE_BUS: 'Der 1-Wire-Bus liefert noch keine stabilen Messungen.',
    AMBIENT_DISAPPEARED: 'Der zuvor erkannte Umgebungssensor ist nicht mehr erreichbar.',
    SCAN_TOO_SLOW: 'Die Busprüfung hat zu lange gedauert.',
    REPLACEMENT_UNCHANGED: 'Es wurde weiterhin derselbe Sensor erkannt.',
    TIMEOUT: 'Die Initialisierung wurde wegen Zeitüberschreitung beendet.',
    PERSISTENCE_FAILED: 'Die Sensorrollen konnten nicht gespeichert werden.',
    WORKER_UNAVAILABLE: 'Die Sensorprüfung konnte nicht gestartet werden.',
};

const time = (value: string | null) => value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString('de-DE') : '–';

const RoleStatus = ({title, role, connected}: {title: string; role: TemperatureSensorRole; connected: boolean}) => {
    const current = connected && role.health === 'OK' ? role.current : null;
    return <SettingsCard title={title}>
        <p className="settings-sensor-temperature">
            <strong>{formatTemperature(current)}</strong>
            <span>Aktuelle Temperatur</span>
        </p>
        <p className={`settings-sensor-health${connected && role.health === 'OK' ? ' settings-sensor-health--ok' : ''}`}>
            {connected ? getTemperatureSensorHealthMessage(role.health) : 'Status veraltet'}
        </p>
        <dl className="settings-facts">
            <div><dt>Sensor-ID</dt><dd className="settings-sensor-id">{role.sensorId ?? '—'}</dd></div>
            {Number.isFinite(role.readingIntervalSeconds) && <div><dt>Messintervall</dt><dd>{role.readingIntervalSeconds} s</dd></div>}
            <div><dt>Letzte gültige Messung</dt><dd>{time(role.lastValidAt)}</dd></div>
        </dl>
    </SettingsCard>;
};

const Candidate = ({title, candidate}: {title: string; candidate: SensorCandidate}) =>
    <p>{title} {candidate.sensorId} · {formatTemperature(candidate.current)} · {time(candidate.measuredAt)}</p>;

export const TemperatureSensorSettings = ({snapshot, connected, onStatusChange}: {
    snapshot: TemperatureSensorsSnapshot; connected: boolean;
    onStatusChange?: (status: {dirty: boolean; busy: boolean; error: boolean}) => void;
}) => {
    const [response, setResponse] = useState<TemperatureSensorsSnapshot>();
    const current = response?.epoch === snapshot.epoch && response.revision > snapshot.revision ? response : snapshot;
    const {settings, setup, canConfigure} = current;
    const [enabledDraft, setEnabledDraft] = useState<boolean>();
    const [intervalDraft, setIntervalDraft] = useState<string>();
    const [selectedMode, setMode] = useState<SensorSetupMode>();
    const [action, setAction] = useState('');
    const [error, setError] = useState('');
    const enabled = enabledDraft ?? settings.ambientEnabled;
    const interval = intervalDraft ?? String(settings.ambientIntervalSeconds);
    const intervalValid = /^[0-9]+$/.test(interval) && Number(interval) >= 5 && Number(interval) <= 3600;
    const active = sensorSetupActive(setup);
    const dirty = enabled !== settings.ambientEnabled || !intervalValid || Number(interval) !== settings.ambientIntervalSeconds;
    const busy = action !== '';
    const hasError = Boolean(error || setup?.issue);
    useEffect(() => onStatusChange?.({dirty, busy, error: hasError}), [dirty, busy, hasError, onStatusChange]);
    const editable = connected && canConfigure && !action;
    const confirmedLegacy = enabled && !settings.ambientEnabled && !settings.processSensorId ? current.process.sensorId ?? undefined : undefined;
    const mode = settings.ambientEnabled ? selectedMode ?? 'PAIR' : 'SINGLE';

    useEffect(() => {
        setEnabledDraft(undefined);
        setIntervalDraft(undefined);
        setMode(undefined);
        setError('');
    }, [snapshot.epoch]);

    const send = async (label: string, operation: () => Promise<TemperatureSensorsSnapshot>) => {
        if (action || (!connected && label !== 'abort')) return;
        setAction(label);
        setError('');
        try {
            setResponse(await operation());
            if (label === 'save') {
                setEnabledDraft(undefined);
                setIntervalDraft(undefined);
            }
        } catch (caught) {
            const message = (caught as {response?: {data?: {error?: unknown}}})?.response?.data?.error;
            setError(typeof message === 'string' ? message : 'Aktion konnte nicht bestätigt werden. Der Controllerstatus wird bei Reconnect synchronisiert.');
        } finally {
            setAction('');
        }
    };

    return <div className="settings-card-stack">
        <div className="settings-cards-pair">
            <RoleStatus title="Prozesssensor" role={current.process} connected={connected}/>
            <RoleStatus title="Umgebungssensor" role={current.ambient} connected={connected}/>
        </div>
        {connected && settings.ambientEnabled && current.ambient.health !== 'OK' &&
            <p className="settings-warning" role="status">Die Umgebungsmessung fehlt. Mit funktionsfähigem Prozesssensor kann weiter gebraut und kalibriert werden.</p>}
        <div className="settings-cards-pair">
            <SettingsCard title="Messkonfiguration">
                <label className="settings-checks">
                    <input type="checkbox" checked={enabled} disabled={!editable} onChange={event => setEnabledDraft(event.target.checked)}/>
                    Umgebungssensor vorhanden
                </label>
                <SettingsNumberField label="Messintervall des Umgebungssensors" unit="s" step={1} min={5} max={3600}
                    value={interval} disabled={!editable || !enabled} invalid={!intervalValid} onChange={setIntervalDraft}/>
                {confirmedLegacy && <p>Beim Speichern wird der bisherige Prozesssensor {confirmedLegacy} für diese Rolle festgehalten.</p>}
                <SettingsActionBar dirty={dirty}>
                    <button type="button" className="settings-secondary" disabled={!editable || !dirty} onClick={() => {
                        setEnabledDraft(undefined);
                        setIntervalDraft(undefined);
                        setError('');
                    }}>Änderungen verwerfen</button>
                    <button type="button" className="settings-primary" disabled={!editable || !intervalValid || !dirty}
                        onClick={() => void send('save', () => TemperatureSensorsRepository.configure(enabled, Number(interval), confirmedLegacy))}>Sensorkonfiguration speichern</button>
                </SettingsActionBar>
            </SettingsCard>
            <SettingsCard title="Sensorzuordnung">
                {!active && <>
                    <label className="settings-select-field settings-card-select">Zuordnung <select className="settings-select" value={mode} disabled={!editable} onChange={event => setMode(event.target.value as SensorSetupMode)}>
                        <option value="SINGLE">Prozesssensor einzeln zuordnen</option>
                        {settings.ambientEnabled && <option value="PAIR">Beide Sensoren zuordnen</option>}
                        {settings.ambientEnabled && settings.ambientSensorId && <option value="PROCESS">Prozesssensor im Paar austauschen</option>}
                        {settings.ambientEnabled && current.process.sensorId && <option value="AMBIENT">Umgebungssensor austauschen</option>}
                    </select></label>
                    <div className="settings-actions">
                        <button type="button" className="settings-secondary" disabled={!editable}
                            onClick={() => void send('start', () => TemperatureSensorsRepository.start(mode))}>Sensorinitialisierung starten</button>
                    </div>
                    {setup?.phase === 'COMPLETED' && <p role="status">Sensorrollen gespeichert. Der Controller prüft die Prozessmessung erneut.</p>}
                    {setup?.phase === 'ABORTED' && <p role="status">Initialisierung abgebrochen. Die gespeicherten Rollen gelten weiter.</p>}
                </>}
                {active && <section className="settings-stack" aria-label="Sensorinitialisierung">
                    {setup.phase === 'WAIT_DISCONNECT' && <p>Prozesssensor abziehen. Den Umgebungssensor angeschlossen lassen.</p>}
                    {setup.phase === 'WAIT_CONNECT' && <p>{setup.mode === 'SINGLE'
                        ? 'Nur den vorgesehenen Prozesssensor anschließen. Weitere Sensoren für die Prüfung trennen.'
                        : 'Prozesssensor wieder anschließen. Den Umgebungssensor angeschlossen lassen.'}</p>}
                    {(setup.phase === 'WAIT_DISCONNECT' || setup.phase === 'WAIT_CONNECT') &&
                        <button type="button" className="settings-primary" disabled={!connected || !!action}
                            onClick={() => void send('scan', () => TemperatureSensorsRepository.advance(setup.id, setup.revision, 'scan'))}>
                            {setup.phase === 'WAIT_DISCONNECT' ? 'Prozesssensor ist abgezogen' : 'Prozesssensor ist angeschlossen'}</button>}
                    {(setup.phase === 'SCAN_AMBIENT' || setup.phase === 'SCAN_PROCESS' || setup.phase === 'VERIFY') &&
                        <p role="status">Controller prüft den Bus · {setup.stableScans} von {setup.requiredScans} stabilen Scans</p>}
                    {setup.ambient && <Candidate title="Umgebungssensor" candidate={setup.ambient}/>}
                    {setup.process && <Candidate title="Prozesssensor" candidate={setup.process}/>}
                    {setup.phase === 'REVIEW' && <button type="button" className="settings-primary" disabled={!connected || !!action}
                        onClick={() => void send('confirm', () => TemperatureSensorsRepository.advance(setup.id, setup.revision, 'confirm'))}>Zuordnung bestätigen</button>}
                    <button type="button" className="settings-secondary" disabled={!!action}
                        onClick={() => void send('abort', () => TemperatureSensorsRepository.advance(setup.id, setup.revision, 'abort'))}>Initialisierung abbrechen</button>
                    {!connected && <p role="status">Verbindung unterbrochen. Der Controller hält die Heizsperre bis zum Abbruch oder Zeitlimit aufrecht.</p>}
                </section>}
                {setup?.issue && <p role="alert">{problems[setup.issue] ?? 'Sensorprüfung fehlgeschlagen.'}</p>}
            </SettingsCard>
        </div>
        {error && <p className="settings-error" role="alert">{error}</p>}
    </div>;
};
