import React, {useEffect, useMemo, useState} from 'react';
import {saveAs} from 'file-saver';
import {CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';
import {CalibrationOverview, CalibrationParameters, CalibrationSample, CalibrationSession, calibrationTerminal} from '../../../model/ThermalCalibration';
import {ThermalRepository} from '../../../repositorys/ThermalRepository';
import {ThermalModelStatus} from '../../../model/ThermalForecast';
import type {TemperatureSensorRole} from '../../../model/TemperatureSensors';
import {ambientReadingText, formatTemperature} from '../../../utils/temperatureSensor';
import {TimeFormatter} from '../../../utils/TimeFormatter';
import {SettingsNumberField} from '../components/SettingsNumberField/SettingsNumberField';

const phases: Record<string, string> = {
    PREPARING: 'Vorbereitung', HEATING: 'Wasser aufheizen', COASTING: 'Nachlauf beobachten',
    COOLING: 'Abkühlen', HOLDING: 'Temperatur halten', ANALYZING: 'Auswertung',
    COMPLETED: 'Abgeschlossen', ABORTED: 'Abgebrochen', ERROR: 'Fehler',
};

const reasons: Record<string, string> = {
    RESTART: 'Der Controller wurde neu gestartet.', TIMEOUT: 'Das Zeitlimit wurde erreicht.',
    OPERATOR_DISCONNECTED: 'Die Bedienerverbindung wurde getrennt.',
    SENSOR_INVALID: 'Die Temperaturmessung ist ungültig.', SENSOR_STALE: 'Temperaturmessungen fehlen.',
    SAFETY: 'Die Heizungs-Safety hat ausgelöst.', START_TEMPERATURE_TOO_HIGH: 'Das Wasser ist für diesen Start zu warm.',
    FEEDBACK_MISMATCH: 'Die Heizungsrückmeldung weicht vom Schaltbefehl ab.',
    CALIBRATION_TEMPERATURE_LIMIT: 'Die Temperaturgrenze der Kalibrierung wurde erreicht.',
    OPERATOR_STOP: 'Die Kalibrierung wurde abgebrochen.', HEATER_STOP: 'Die Heizung wurde manuell ausgeschaltet.',
    AGITATOR_STOP: 'Das Rührwerk wurde manuell gestoppt.', SHUTDOWN: 'Der Controller wurde heruntergefahren.',
    OUTPUT_STOP_FAILED: 'Das Abschalten der Ausgänge konnte nicht bestätigt werden.',
};

const formatTime = (value: number) => TimeFormatter.formatSecondsToHMS(Math.floor(value));
const errorMessage = (error: unknown, fallback: string) => {
    const body = (error as {response?: {data?: {error?: unknown}}})?.response?.data;
    return typeof body?.error === 'string' ? body.error : fallback;
};
const updateSession = (previous: CalibrationSession | undefined, next: CalibrationSession) => previous
    && (previous.id === next.id ? previous.revision > next.revision : previous.startedAt > next.startedAt) ? previous : next;

export const ThermalModelSummary = ({model}: {model: ThermalModelStatus}) => {
    const [download, setDownload] = useState<'idle' | 'loading' | 'error'>('idle');
    return <details className="settings-model settings-stack">
        <summary>Thermisches Anlagenmodell</summary>
        {Object.entries(model.rampSegmentsByContext).map(([context, count]) => <p key={context}>
            {context === 'WATER_HEATING' ? 'Wasser aufheizen' : 'Maische aufheizen'} · {count} aktuelle Messfenster</p>)}
        {model.profiles.map(profile => <p key={profile.id}>
            {new Date(profile.observedAt).toLocaleDateString('de-DE')} · {profile.parameters.waterLiters} L Wasser ·
            {profile.parameters.targetTemperature} °C · {profile.quality.rampSegments} Aufheizfenster · {profile.quality.validCycles} gültige Zyklen
        </p>)}
        <p>{model.comparedPhases} Aufheizzeiten verglichen
            {model.meanAbsoluteErrorSeconds !== null && ` · mittlere absolute Abweichung ${model.meanAbsoluteErrorSeconds} s`}</p>
        <button type="button" className="settings-secondary" disabled={download === 'loading'} onClick={() => {
            setDownload('loading');
            void ThermalRepository.modelExport().then(file => {
                saveAs(file, 'thermisches-anlagenmodell.json');
                setDownload('idle');
            }).catch(() => setDownload('error'));
        }}>Anlagenmodell exportieren</button>
        {download === 'error' && <p role="alert">Das Anlagenmodell konnte nicht heruntergeladen werden.</p>}
    </details>;
};

const calibrationSeries = [
    {axis: 'temperature', key: 'temperature', name: 'Isttemperatur (°C)', stroke: 'var(--color-warning)'},
    {axis: 'temperature', key: 'targetTemperature', name: 'Solltemperatur (°C)', stroke: 'var(--color-success)'},
    {axis: 'temperature', key: 'thermalControl.switchOnTemperature', name: 'Einschaltgrenze (°C)', stroke: 'var(--color-info)', dash: '4 2', step: true},
    {axis: 'temperature', key: 'thermalControl.switchOffTemperature', name: 'Ausschaltgrenze (°C)', stroke: 'var(--accent)', dash: '4 2', step: true},
    {axis: 'heater', key: 'heater', name: 'Heizungsbefehl', stroke: 'var(--color-warning)', step: true},
    {axis: 'heater', key: 'demand', name: 'Heizanforderung', stroke: 'var(--color-info)', dash: '4 2', step: true},
    {axis: 'heater', key: 'feedback', name: 'Heizungsrückmeldung', stroke: 'var(--color-success)', step: true},
    {axis: 'gradient', key: 'gradient', name: 'Gradient (K/s)', stroke: 'var(--text-primary)', dash: '3 3'},
    {axis: 'temperature', key: 'ambientAuto', name: 'Umgebung automatisch (°C)', stroke: 'var(--color-info)', dash: '2 3'},
    {axis: 'temperature', key: 'ambientManual', name: 'Umgebung manuell (°C)', stroke: 'var(--text-primary)', dash: '2 3'},
];

const CalibrationChart = React.memo(({samples, events}: {samples: CalibrationSample[]; events: CalibrationSession['events']}) => {
    const data = useMemo(() => samples.map(sample => ({
        ...sample, heater: Number(sample.thermalControl.heaterCommanded), demand: Number(sample.thermalControl.heaterRequested),
        feedback: sample.thermalControl.heaterFeedback === null ? null : Number(sample.thermalControl.heaterFeedback),
        ambientAuto: sample.thermalControl.ambientValidity === 'VALID' && sample.thermalControl.ambientSource === 'SENSOR'
            ? sample.thermalControl.ambientTemperatureC : null,
        ambientManual: sample.thermalControl.ambientValidity === 'VALID' && sample.thermalControl.ambientSource === 'MANUAL'
            ? sample.thermalControl.ambientTemperatureC : null,
    })), [samples]);
    const phaseEvents = events.filter(event => event.elapsedSeconds !== undefined);
    return <>
        <div className="thermal-settings-preview" aria-label="Messkurven der Kalibrierung">
            <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{top: 10, right: 4, bottom: 4, left: 0}}>
                    <CartesianGrid stroke="var(--border-default)" strokeDasharray="3 3"/>
                    <XAxis dataKey="processElapsedSeconds" type="number" domain={['dataMin', 'dataMax']} allowDataOverflow minTickGap={20} tickFormatter={formatTime}/>
                    <YAxis yAxisId="temperature" unit=" °C" width={70} domain={['auto', 'auto']}/>
                    <YAxis yAxisId="heater" orientation="right" width={36} domain={[-0.15, 3]} allowDataOverflow ticks={[0, 1]} tickFormatter={value => value ? 'Ein' : 'Aus'}/>
                    <YAxis yAxisId="gradient" hide width={0} domain={['auto', 'auto']}/>
                    <Tooltip isAnimationActive={false} labelFormatter={value => formatTime(Number(value))} formatter={(value, name) =>
                        [String(name).startsWith('Heiz') ? (Number(value) ? 'Ein' : 'Aus') : Number(value).toFixed(2), name]}/>
                    {phaseEvents.map((event, index) =>
                        <ReferenceLine key={index} yAxisId="temperature" x={event.elapsedSeconds}
                            stroke="var(--text-primary)" strokeOpacity={0.45} strokeDasharray="3 4"/>)}
                    {calibrationSeries.map(series => <Line key={series.key}
                        yAxisId={series.axis} dataKey={series.key} name={series.name}
                        type={series.step ? 'stepAfter' : 'linear'} stroke={series.stroke}
                        strokeDasharray={series.dash} strokeWidth={2} dot={false} isAnimationActive={false}/>)}
                </LineChart>
            </ResponsiveContainer>
        </div>
        <ul className="thermal-legend" aria-label="Legende der Messkurven">
            {calibrationSeries.map(series => <li key={series.key}>
                <i className="thermal-key" style={{borderColor: series.stroke, borderTopStyle: series.dash ? 'dashed' : 'solid'}}/>{series.name}
            </li>)}
        </ul>
        {phaseEvents.length > 0 && <ul className="thermal-legend setting-description" aria-label="Kalibrierungsabschnitte">
            {phaseEvents.map((event, index) => <li key={index}>{formatTime(event.elapsedSeconds!)} · {phases[event.phase] ?? event.phase}</li>)}
        </ul>}
    </>;
});

const initialDraft = {waterLiters: '', targetTemperature: '', ambientTemperatureC: '', cycles: '', maxSeconds: ''};
type Draft = typeof initialDraft;
const fields: {key: keyof Draft; label: string; unit: string; step: number}[] = [
    {key: 'waterLiters', label: 'Tatsächliche Wassermenge', unit: 'L', step: 0.1},
    {key: 'targetTemperature', label: 'Kalibrierungsziel', unit: '°C', step: 1},
    {key: 'ambientTemperatureC', label: 'Umgebungstemperatur (optional)', unit: '°C', step: 0.1},
    {key: 'cycles', label: 'Haltezyklen', unit: '', step: 1},
    {key: 'maxSeconds', label: 'Zeitlimit', unit: 's', step: 60},
];

export const CalibrationPanel = ({socketId, realtime, onProfileChange, ambient, sensorSetupInProgress}: {
    socketId?: string; realtime?: CalibrationSession | null; onProfileChange?: () => void;
    ambient?: TemperatureSensorRole; sensorSetupInProgress?: boolean;
}) => {
    const [overview, setOverview] = useState<CalibrationOverview>();
    const [current, setCurrent] = useState<CalibrationSession>();
    const [selected, setSelected] = useState('');
    const [archive, setArchive] = useState<CalibrationSession>();
    const [series, setSeries] = useState<{id: string; samples: CalibrationSample[]}>({id: '', samples: []});
    const [draft, setDraft] = useState(initialDraft);
    const [mode, setMode] = useState<CalibrationParameters['agitatorMode']>('OFF');
    const [filled, setFilled] = useState(false);
    const [format, setFormat] = useState<'csv' | 'json'>('csv');
    const [request, setRequest] = useState('');
    const [error, setError] = useState('');
    const [profileStatus, setProfileStatus] = useState<string>();
    const [refresh, setRefresh] = useState(0);
    const [stopping, setStopping] = useState(false);
    const terminalRevision = realtime && calibrationTerminal(realtime.phase) ? `${realtime.id}:${realtime.phase}` : '';

    useEffect(() => {
        let active = true;
        void ThermalRepository.overview().then(result => {
            if (!active) return;
            setOverview(result);
            setCurrent(previous => {
                const reported = result.session ?? result.sessions.find(session => session.id === previous?.id);
                return reported ? updateSession(previous, reported) : previous;
            });
            setDraft(previous => ({...previous,
                targetTemperature: previous.targetTemperature || String(result.capabilities.defaults.targetTemperature),
                cycles: previous.cycles || String(result.capabilities.defaults.cycles),
                maxSeconds: previous.maxSeconds || String(result.capabilities.defaults.maxSeconds),
            }));
        }).catch(error => {
            if (active) setError(errorMessage(error, 'Kalibrierungsstatus konnte nicht geladen werden.'));
        });
        return () => {active = false;};
    }, [socketId, refresh, terminalRevision]);

    useEffect(() => {
        if (realtime) setCurrent(previous => updateSession(previous, realtime));
    }, [realtime]);

    const displayed = selected && selected !== current?.id ? archive?.id === selected ? archive : undefined : current;
    const displayedId = selected || current?.id;
    const samples = displayedId === series.id ? series.samples : [];
    const sequence = samples.at(-1)?.sequence ?? 0;
    const cursor = displayed?.cursor;
    const lastSample = displayed?.lastSample;
    useEffect(() => {
        if (!displayedId || (displayedId === series.id && cursor !== undefined && cursor <= sequence)) return;
        if (cursor === sequence + 1 && lastSample?.sequence === cursor && displayedId === series.id) {
            setSeries(previous => ({id: displayedId, samples: [...previous.samples, lastSample]}));
            return;
        }
        let active = true;
        void ThermalRepository.samples(displayedId, sequence).then(({measurements, ...session}) => {
            if (!active) return;
            setArchive(session);
            setSeries(previous => previous.id === displayedId
                ? {id: displayedId, samples: [...previous.samples, ...measurements.filter(row => row.sequence > (previous.samples.at(-1)?.sequence ?? 0))]}
                : {id: displayedId, samples: measurements});
        }).catch(error => {
            if (active) setError(errorMessage(error, 'Messdaten konnten nicht geladen werden.'));
        });
        return () => {active = false;};
    }, [displayedId, cursor, lastSample, sequence, series.id, refresh]);

    const active = current !== undefined && !calibrationTerminal(current.phase);
    const limits = overview?.capabilities;
    const range = limits?.waterLiters;
    const ready = Boolean(socketId && limits?.ready && range && filled && draft.waterLiters
        && draft.targetTemperature && draft.cycles && draft.maxSeconds && !active && !request && !sensorSetupInProgress);
    const counts = displayed?.thermalCycles ?? [];
    const validCycles = counts.filter(cycle => cycle.valid).length;
    const peak = [...counts].reverse().find(cycle => cycle.valid && cycle.peakTemperature !== undefined);

    const act = async (label: string, operation: () => Promise<void>, fallback: string) => {
        if (request) return;
        setRequest(label);
        setError('');
        try {
            await operation();
        } catch (error) {
            setError(errorMessage(error, fallback));
        } finally {
            setRequest('');
        }
    };

    return <div className="settings-split calibration-panel">
        <div className="settings-stack">
            <h3>Kalibrierungsparameter</h3>
            {limits && <><div className="settings-fields">
                {fields.map(({key, label, unit, step}) => {
                    const range = limits[key];
                    return <SettingsNumberField key={key} label={label} unit={unit} step={step} disabled={active}
                        min={range?.[0]} max={range?.[1]} value={draft[key]}
                        description={key === 'ambientTemperatureC' ? 'Manueller Ersatzwert, falls keine gültige automatische Messung verfügbar ist.' : undefined}
                        onChange={value => setDraft(previous => ({...previous, [key]: value}))}/>;
                })}
                <label className="settings-select-field">Rührwerk <select className="settings-select" value={mode} disabled={active} onChange={event => setMode(event.target.value as CalibrationParameters['agitatorMode'])}>
                    {limits.agitatorModes.map(value => <option key={value} value={value}>{value === 'OFF' ? 'Aus' : 'Dauerbetrieb'}</option>)}
                </select></label>
            </div>
            {ambient && ambient.health !== 'DISABLED' && <p>{ambientReadingText(ambient)}</p>}
            <p>{range ? `Freigegebene Füllmenge ${range[0]}–${range[1]} L` : 'Für diese Anlage ist kein Füllmengenbereich freigegeben.'}</p>
            <p>Hysterese {limits.temperatureControl.hysteresisWidth} K · Vorlauf Wasser {limits.temperatureControl.waterHeatingLead} K beim Aufheizen, {limits.temperatureControl.waterHoldingLead} K beim Halten</p>
            <label className="settings-checks"><input type="checkbox" checked={filled} disabled={active} onChange={event => setFilled(event.target.checked)}/> Die eingetragene Wassermenge ist eingefüllt und ich bleibe an der Anlage.</label>
            <div className="settings-actions">
                <button type="button" className="settings-primary" disabled={!ready} onClick={() => void act('start', async () => {
                    const session = await ThermalRepository.start({
                        waterLiters: Number(draft.waterLiters), targetTemperature: Number(draft.targetTemperature),
                        ambientTemperatureC: draft.ambientTemperatureC === '' ? null : Number(draft.ambientTemperatureC),
                        cycles: Number(draft.cycles), maxSeconds: Number(draft.maxSeconds), agitatorMode: mode, waterConfirmed: filled,
                    }, socketId!);
                    setCurrent(previous => updateSession(previous, session));
                    setSelected('');
                    setFilled(false);
                }, 'Kalibrierung konnte nicht gestartet werden.')}>Kalibrierung starten</button>
                <button type="button" className="settings-secondary" onClick={() => {setError(''); setRefresh(value => value + 1);}}>Status aktualisieren</button>
            </div></>}
            {active && <button type="button" className="settings-secondary" disabled={stopping} onClick={() => {
                setStopping(true);
                setError('');
                void ThermalRepository.stop(current!.id).then(result => {
                    setCurrent(previous => updateSession(previous, result));
                    setRefresh(value => value + 1);
                }).catch(error => setError(errorMessage(error, 'Kalibrierung konnte nicht abgebrochen werden.')))
                    .finally(() => setStopping(false));
            }}>Kalibrierung abbrechen</button>}
        </div>
        <div className="settings-stack settings-preview-column">
            <h3>Kalibrierungsstatus</h3>
            {!socketId && <p role="status">Die Bedienerverbindung ist unterbrochen. Der angezeigte Status kann veraltet sein.</p>}
            {!!overview?.sessions.length && <label className="settings-select-field">Gespeicherte Kalibrierung <select className="settings-select" value={selected} onChange={event => {
                setSelected(event.target.value); setProfileStatus(undefined); setError('');
            }}><option value="">Aktuelle Sitzung</option>
                {overview.sessions.map(session => <option key={session.id} value={session.id}>
                    {new Date(session.startedAt).toLocaleString('de-DE')} · {phases[session.phase]}
                </option>)}
            </select></label>}
            {displayed && <>
                <p role="status">{phases[displayed.phase]} · {validCycles} gültige und {counts.length - validCycles} verworfene Zyklen
                    {peak && ` · Nachlauf ${peak.overrun?.toFixed(2)} K · Spitze ${peak.peakTemperature} °C`}</p>
                {displayed.lastSample && <dl className="settings-metrics">
                    <div><dt>Letzte Isttemperatur</dt><dd>{formatTemperature(displayed.lastSample.temperature)}</dd></div>
                    <div><dt>Messzeit seit Start</dt><dd>{formatTime(displayed.lastSample.processElapsedSeconds)}</dd></div>
                </dl>}
                {displayed.reason && <p>{reasons[displayed.reason] ?? displayed.reason}</p>}
                {displayed.lastSample?.thermalControl.ambientValidity === 'VALID' && <p>
                    Umgebung zur letzten Messung {formatTemperature(displayed.lastSample.thermalControl.ambientTemperatureC)}
                    {displayed.lastSample.thermalControl.ambientSource === 'MANUAL' ? ' · manuell' : ' · automatisch'}</p>}
                {samples.length > 0 && <CalibrationChart samples={samples} events={displayed.events}/>}
                {displayed.analysis.map(group => <p key={group.context}>
                    {group.context === 'WATER_HEATING' ? 'Wasser aufheizen' : 'Wasser halten'} · {group.validCycles} gültig ·
                    statischer Vorlauf {group.staticLead} K · {group.suggestedLead == null ? 'Kein belastbarer Vorlaufvorschlag' : `Vorschlag ${group.suggestedLead} K`}
                </p>)}
                {calibrationTerminal(displayed.phase) && <>
                    <div className="settings-actions">
                        <label className="settings-select-field">Exportformat <select className="settings-select" value={format} onChange={event => setFormat(event.target.value as 'csv' | 'json')}>
                            <option value="csv">CSV</option><option value="json">JSON</option>
                        </select></label>
                        <button type="button" className="settings-secondary" disabled={!!request || displayed.cursor === 0}
                            onClick={() => void act('export', async () => {
                                const blob = await ThermalRepository.export(displayed.id, format);
                                saveAs(blob, `kalibrierung-${displayed.id}.${format}`);
                            }, 'Messdaten konnten nicht heruntergeladen werden.')}>
                            {request === 'export' ? 'Messdaten werden geladen…' : 'Messdaten exportieren'}</button>
                    </div>
                    {displayed.cursor === 0 && <p>Für diese Kalibrierung liegen keine Messdaten vor.</p>}
                </>}
                {displayed.phase === 'COMPLETED' && validCycles > 0 && <button type="button" className="settings-secondary" disabled={!!request}
                    onClick={() => {
                        if (window.confirm('Dieses Wasserprofil für das Anlagenmodell übernehmen?')) void act('profile', async () => {
                            await ThermalRepository.adoptProfile(displayed.id);
                            setProfileStatus('Profil übernommen.');
                            onProfileChange?.();
                        }, 'Profil konnte nicht übernommen werden.');
                    }}>Kalibrierungsprofil übernehmen</button>}
            </>}
            {profileStatus && <p role="status">{profileStatus}</p>}
            {!displayed && !error && <p role="status">{overview ? 'Keine Kalibrierung ausgewählt.' : 'Kalibrierungsstatus wird geladen…'}</p>}
            {error && <p role="alert" className="settings-error">{error}</p>}
        </div>
    </div>;
};
