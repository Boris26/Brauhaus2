import React from 'react';
import './SettingsPage.css';
import {TemperatureControlPreview, thermalContexts} from './TemperatureControlPreview';
import { PushService, getPermissionState, isPushSupported } from '../../../utils/pushService';
import { AudioRepository } from '../../../repositorys/AudioRepository';
import { SOUND_LABELS, SOUND_TYPES, SoundType } from '../../../enums/eSoundType';
import { UiMode } from '../../../enums/eUiMode';
import { getUiMode, setUiMode } from '../../../utils/uiMode';
import PaletteOutlinedIcon from '@mui/icons-material/PaletteOutlined';
import NotificationsNoneOutlinedIcon from '@mui/icons-material/NotificationsNoneOutlined';
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined';
import WaterDropOutlinedIcon from '@mui/icons-material/WaterDropOutlined';
import VolumeUpOutlinedIcon from '@mui/icons-material/VolumeUpOutlined';
import HealthAndSafetyOutlinedIcon from '@mui/icons-material/HealthAndSafetyOutlined';
import PrecisionManufacturingOutlinedIcon from '@mui/icons-material/PrecisionManufacturingOutlined';
import SensorsOutlinedIcon from '@mui/icons-material/SensorsOutlined';
import {AgitatorSettings} from '../../../model/AgitatorSettings';
import {AgitatorSettingsRepository} from '../../../repositorys/AgitatorSettingsRepository';
import {OperationalSettings, OperationalSettingsSection, TemperatureLearningStatus} from '../../../model/OperationalSettings';
import {OperationalSettingsRepository} from '../../../repositorys/OperationalSettingsRepository';
import {TemperatureSensorRealtimeState} from '../../../model/RealtimeControllerState';
import {getTemperatureSensorMessage} from '../../../utils/temperatureSensor';
import {SettingsNumberField} from '../components/SettingsNumberField/SettingsNumberField';
import {SettingsAccordion} from '../components/SettingsAccordion/SettingsAccordion';
import {FermentationNotificationSettings} from '../components/FermentationNotificationSettings/FermentationNotificationSettings';
import {PageHeader} from '../../../components/PageLayout/PageLayout';
import {CalibrationSession} from '../../../model/ThermalCalibration';
import {CalibrationPanel, ThermalModelSummary} from './CalibrationPanel';
import {TemperatureSensorSettings} from './TemperatureSensorSettings';
import {sensorSetupActive, TemperatureSensorsSnapshot} from '../../../model/TemperatureSensors';

interface SettingsPageProps {
    debug: boolean;
    setDebug: (debug: boolean) => void;
    agitatorDefaultsSnapshot?: AgitatorSettings;
    temperatureSensor?: TemperatureSensorRealtimeState;
    socketConnected?: boolean;
    socketId?: string;
    calibration?: CalibrationSession | null;
    temperatureSensors?: TemperatureSensorsSnapshot;
    temperatureSensorsFresh?: boolean;
}

interface SettingsPageState {
    autoConnect: boolean;
    notificationsEnabled: boolean;
    temperatureUnit: 'celsius' | 'fahrenheit';
    statusMessage: string | null;
    pushSupported: boolean;
    pushPermission: NotificationPermission;
    pushSubscribed: boolean;
    pushLoading: boolean;
    pushError: string | null;
    soundPlaying: SoundType | null;
    soundError: string | null;
    agitatorSettings?: AgitatorSettings;
    agitatorDraft?: {speed: string; intervalOnMinutes: string; intervalOffMinutes: string};
    pendingAgitatorSnapshot?: AgitatorSettings;
    agitatorLoading: boolean;
    agitatorSaving: boolean;
    agitatorError: string | null;
    operationalSettings?: OperationalSettings;
    operationalDrafts?: Record<OperationalSettingsSection, Record<string, string | boolean>>;
    operationalLoading: boolean;
    temperatureLearning?: TemperatureLearningStatus;
    resettingLearning?: boolean;
    learningError?: string;
    sectionSaving: OperationalSettingsSection | null;
    operationalError: string | null;
    sectionErrors: Partial<Record<OperationalSettingsSection, string>>;
}

export class SettingsPage extends React.Component<SettingsPageProps, SettingsPageState> {
    constructor(props: SettingsPageProps) {
        super(props);

        this.state = {
            autoConnect: true,
            notificationsEnabled: false,
            temperatureUnit: 'celsius',
            statusMessage: null,
            pushSupported: isPushSupported(),
            pushPermission: getPermissionState(),
            pushSubscribed: false,
            pushLoading: false,
            pushError: null,
            soundPlaying: null,
            soundError: null,
            agitatorSettings: undefined,
            agitatorDraft: undefined,
            pendingAgitatorSnapshot: undefined,
            agitatorLoading: true,
            agitatorSaving: false,
            agitatorError: null,
            operationalSettings: undefined,
            operationalDrafts: undefined,
            operationalLoading: true,
            sectionSaving: null,
            operationalError: null,
            sectionErrors: {},
        };
    }

    private soundRequestActive = false;
    private isMountedComponent = false;

    private setStateWhileMounted<K extends keyof SettingsPageState>(state: Pick<SettingsPageState, K>): void {
        if (this.isMountedComponent) {
            this.setState(state);
        }
    }

    componentDidMount() {
        this.isMountedComponent = true;
        this.refreshPushState();
        void this.loadAgitatorSettings();
        void this.loadOperationalSettingsSnapshot();
    }

    componentWillUnmount() {
        this.isMountedComponent = false;
    }

    componentDidUpdate(previousProps: SettingsPageProps) {
        const snapshot = this.props.agitatorDefaultsSnapshot;
        if (snapshot && snapshot !== previousProps.agitatorDefaultsSnapshot) {
            if (this.isAgitatorDirty()) {
                this.setState({pendingAgitatorSnapshot: snapshot});
            } else {
                this.adoptAgitatorSettings(snapshot);
            }
        }
    }

    private draftFor = (settings: AgitatorSettings) => ({
        speed: String(settings.speed),
        intervalOnMinutes: String(settings.intervalOnMinutes),
        intervalOffMinutes: String(settings.intervalOffMinutes),
    });

    private adoptAgitatorSettings = (settings: AgitatorSettings) => this.setState({
        agitatorSettings: settings,
        agitatorDraft: this.draftFor(settings),
        pendingAgitatorSnapshot: undefined,
        agitatorError: null,
    });

    private isAgitatorDirty = () => {
        const {agitatorSettings, agitatorDraft} = this.state;
        return Boolean(agitatorSettings && agitatorDraft && (
            agitatorDraft.speed !== String(agitatorSettings.speed)
            || agitatorDraft.intervalOnMinutes !== String(agitatorSettings.intervalOnMinutes)
            || agitatorDraft.intervalOffMinutes !== String(agitatorSettings.intervalOffMinutes)
        ));
    };

    loadAgitatorSettings = async () => {
        this.setState({agitatorLoading: true, agitatorError: null, agitatorSettings: undefined, agitatorDraft: undefined, pendingAgitatorSnapshot: undefined});
        try {
            const settings = await AgitatorSettingsRepository.get();
            if (this.isMountedComponent) this.setState({agitatorSettings: settings, agitatorDraft: this.draftFor(settings), agitatorLoading: false});
        } catch (error) {
            if (this.isMountedComponent) this.setState({
                agitatorSettings: undefined,
                agitatorDraft: undefined,
                agitatorLoading: false,
                agitatorError: 'Rührwerk-Standardwerte konnten nicht geladen werden.',
            });
        }
    };

    private agitatorValidationError = (): string | null => {
        const draft = this.state.agitatorDraft;
        if (!draft) return 'Keine Controllerwerte geladen.';
        if (!draft.speed.trim() || !draft.intervalOnMinutes.trim() || !draft.intervalOffMinutes.trim()) return 'Alle drei Werte sind erforderlich.';
        const speed = Number(draft.speed);
        const on = Number(draft.intervalOnMinutes);
        const off = Number(draft.intervalOffMinutes);
        if (!Number.isInteger(speed) || speed < 0 || speed > 100) return 'Geschwindigkeit muss eine Ganzzahl zwischen 0 und 100 sein.';
        if (!Number.isFinite(on) || on <= 0) return 'Laufzeit muss größer als 0 sein.';
        if (!Number.isFinite(off) || off <= 0) return 'Pausenzeit muss größer als 0 sein.';
        return null;
    };

    saveAgitatorSettings = async () => {
        const draft = this.state.agitatorDraft;
        const validationError = this.agitatorValidationError();
        if (!draft || validationError || this.state.agitatorSaving) return;
        const settings: AgitatorSettings = {
            speed: Number(draft.speed),
            intervalOnMinutes: Number(draft.intervalOnMinutes),
            intervalOffMinutes: Number(draft.intervalOffMinutes),
        };
        this.setState({agitatorSaving: true, agitatorError: null});
        try {
            const confirmed = await AgitatorSettingsRepository.update(settings);
            if (this.isMountedComponent) this.setState({
                agitatorSettings: confirmed,
                agitatorDraft: this.draftFor(confirmed),
                pendingAgitatorSnapshot: undefined,
                agitatorSaving: false,
                statusMessage: 'Rührwerk-Standardwerte gespeichert.',
            });
        } catch (error: any) {
            const backendMessage = error?.response?.data?.error;
            if (this.isMountedComponent) this.setState({
                agitatorSaving: false,
                agitatorError: typeof backendMessage === 'string' && backendMessage.length > 0
                    ? backendMessage
                    : 'Rührwerk-Standardwerte konnten nicht gespeichert werden.',
            });
        }
    };

    changeAgitatorDraft = (field: keyof NonNullable<SettingsPageState['agitatorDraft']>, value: string) => {
        this.setState((state) => state.agitatorDraft ? ({
            agitatorDraft: {...state.agitatorDraft, [field]: value},
            agitatorError: null,
        }) : null);
    };

    private createOperationalDrafts = (settings: OperationalSettings): SettingsPageState['operationalDrafts'] => ({
        waterFilling: {
            pulsesPerLiter: String(settings.waterFilling.pulsesPerLiter),
            sensorStartDelaySeconds: String(settings.waterFilling.sensorStartDelaySeconds),
        },
        audio: {
            enabled: settings.audio.enabled,
            confirmationRepeatSeconds: String(settings.audio.confirmationRepeatSeconds),
            alarmRepeatSeconds: String(settings.audio.alarmRepeatSeconds),
        },
        processSafety: {
            heatingTimeoutMinutes: String(settings.processSafety.heatingTimeoutMinutes),
            confirmationTimeoutMinutes: String(settings.processSafety.confirmationTimeoutMinutes),
        },
        temperatureControl: this.thermalDraft(settings.temperatureControl),
        heaterSafety: {
            offGracePeriodSeconds: String(settings.heaterSafety.offGracePeriodSeconds),
            maxOffTemperatureRise: String(settings.heaterSafety.maxOffTemperatureRise),
            riseObservationWindowSeconds: String(settings.heaterSafety.riseObservationWindowSeconds),
        },
    });

    private thermalDraft = (settings: OperationalSettings['temperatureControl']): Record<string, string | boolean> =>
        Object.fromEntries(Object.entries(settings ?? {}).map(([field, value]) => [field, typeof value === 'boolean' ? value : String(value)]));

    private resetThermalDraft = (defaults: boolean) => {
        this.setState(state => {
            const source = defaults ? state.operationalSettings?.temperatureControlDefaults : state.operationalSettings?.temperatureControl;
            return source && state.operationalDrafts ? {
                operationalDrafts: {...state.operationalDrafts, temperatureControl: this.thermalDraft(source)},
                sectionErrors: {...state.sectionErrors, temperatureControl: undefined},
            } : null;
        });
    };

    loadOperationalSettingsSnapshot = async () => {
        this.setState({operationalLoading: true, operationalError: null});
        try {
            const settings = await OperationalSettingsRepository.get();
            if (!this.isMountedComponent) return;
            this.setState({operationalSettings: settings, operationalDrafts: this.createOperationalDrafts(settings), operationalLoading: false});
            if (settings.temperatureControl?.shadowEnabled !== undefined) void this.loadLearningStatus();
        } catch {
            if (this.isMountedComponent) this.setState({operationalSettings: undefined, operationalDrafts: undefined, operationalLoading: false, operationalError: 'Betriebseinstellungen konnten nicht geladen werden.'});
        }
    };

    private loadLearningStatus = async (reset = false) => {
        if (this.state.resettingLearning) return;
        if (reset) this.setState({resettingLearning: true, learningError: undefined});
        try {
            const temperatureLearning = await (reset ? OperationalSettingsRepository.resetTemperatureLearning()
                : OperationalSettingsRepository.getTemperatureLearning());
            this.setStateWhileMounted({temperatureLearning, resettingLearning: false, learningError: undefined});
        } catch (error) {
            this.setStateWhileMounted({resettingLearning: false, learningError: this.formatOperationalApiError(error,
                reset ? 'Lernwerte konnten nicht zurückgesetzt werden.' : 'Lernstatus konnte nicht geladen werden.')});
        }
    };

    private formatOperationalApiError = (error: any, fallback: string): string => {
        const data = error?.response?.data;
        const message = data?.error?.message ?? data?.error ?? data?.message ?? data?.detail;
        return typeof message === 'string' && message.trim() ? message : fallback;
    };

    updateOperationalDraft = (section: OperationalSettingsSection, field: string, value: string | boolean) => {
        this.setState((state) => state.operationalDrafts ? ({
            operationalDrafts: {...state.operationalDrafts, [section]: {...state.operationalDrafts[section], [field]: value}},
            sectionErrors: {...state.sectionErrors, [section]: undefined},
        }) : null);
    };

    private buildSectionPayload = (section: OperationalSettingsSection): OperationalSettings[OperationalSettingsSection] | null => {
        const draft = this.state.operationalDrafts?.[section];
        if (!draft) return null;
        const payload: Record<string, number | boolean> = {};
        for (const [field, value] of Object.entries(draft)) {
            if (typeof value === 'boolean') payload[field] = value;
            else if (!value.trim() || !Number.isFinite(Number(value))) return null;
            else payload[field] = Number(value);
        }
        return payload as unknown as OperationalSettings[OperationalSettingsSection];
    };

    saveOperationalSettingsSection = async (section: OperationalSettingsSection) => {
        const payload = this.buildSectionPayload(section);
        if (!payload || this.state.sectionSaving) return;
        this.setState({sectionSaving: section, sectionErrors: {...this.state.sectionErrors, [section]: undefined}});
        try {
            const confirmed = await OperationalSettingsRepository.updateSection(section, payload as any);
            if (this.isMountedComponent) this.setState((state) => state.operationalSettings && state.operationalDrafts ? ({
                operationalSettings: {...state.operationalSettings, [section]: confirmed},
                operationalDrafts: {...state.operationalDrafts, [section]: this.createOperationalDrafts({...state.operationalSettings, [section]: confirmed} as OperationalSettings)![section]},
                sectionSaving: null,
                statusMessage: 'Betriebseinstellungen gespeichert.',
            }) : ({
                operationalSettings: state.operationalSettings,
                operationalDrafts: state.operationalDrafts,
                sectionSaving: null,
                statusMessage: state.statusMessage,
            }));
        } catch (error) {
            if (this.isMountedComponent) this.setState({sectionSaving: null, sectionErrors: {...this.state.sectionErrors, [section]: this.formatOperationalApiError(error, 'Einstellungen konnten nicht gespeichert werden.')}});
        }
    };

    refreshPushState = async () => {
        const pushSupported = isPushSupported();
        if (!pushSupported) {
            this.setStateWhileMounted({
                pushSupported: false,
                pushPermission: getPermissionState(),
                pushSubscribed: false,
            });
            return;
        }

        try {
            const subscription = await PushService.getSubscription();
            this.setStateWhileMounted({
                pushSupported,
                pushPermission: getPermissionState(),
                pushSubscribed: Boolean(subscription),
                pushError: null,
            });
        } catch (error) {
            this.setStateWhileMounted({
                pushSupported,
                pushPermission: getPermissionState(),
                pushSubscribed: false,
                pushError: this.formatPushError(error),
            });
        }
    };

    formatPushError = (error: unknown): string => {
        if (error instanceof Error) {
            return error.message;
        }
        return 'Push-Benachrichtigungen konnten nicht aktualisiert werden.';
    };

    get permissionLabel(): string {
        switch (this.state.pushPermission) {
            case 'granted':
                return 'Erlaubt';
            case 'denied':
                return 'Blockiert';
            default:
                return 'Nicht angefragt';
        }
    }

    handlePushToggle = async () => {
        this.setState({ pushLoading: true, pushError: null, statusMessage: null });
        try {
            if (this.state.pushSubscribed) {
                await PushService.unsubscribe();
                this.setStateWhileMounted({ statusMessage: 'Push-Benachrichtigungen deaktiviert.' });
            } else {
                await PushService.subscribe();
                this.setStateWhileMounted({ statusMessage: 'Push-Benachrichtigungen aktiviert.' });
            }
            if (this.isMountedComponent) await this.refreshPushState();
        } catch (error) {
            this.setStateWhileMounted({
                pushError: this.formatPushError(error),
                pushPermission: getPermissionState(),
            });
        } finally {
            this.setStateWhileMounted({ pushLoading: false });
        }
    };

    handlePushTest = async () => {
        this.setState({ pushLoading: true, pushError: null, statusMessage: null });
        try {
            await PushService.sendTestNotification();
            this.setStateWhileMounted({ statusMessage: 'Testnachricht wurde an den Controller übergeben.' });
        } catch (error) {
            this.setStateWhileMounted({ pushError: this.formatPushError(error) });
        } finally {
            this.setStateWhileMounted({ pushLoading: false });
        }
    };

    handleUiModeChange = (nextMode: UiMode) => {
        if (nextMode === getUiMode()) return;
        setUiMode(nextMode);
        window.location.reload();
    };

    handleSoundTest = async (sound: SoundType) => {
        if (this.soundRequestActive) {
            return;
        }

        this.soundRequestActive = true;
        this.setState({ soundPlaying: sound, soundError: null });
        try {
            await AudioRepository.testSound(sound);
        } catch (error) {
            this.setStateWhileMounted({ soundError: 'Sound konnte nicht abgespielt werden.' });
        } finally {
            this.soundRequestActive = false;
            this.setStateWhileMounted({ soundPlaying: null });
        }
    };

    handleSave = () => {
        this.setState({ statusMessage: 'Einstellungen gespeichert.' });
    };

    handleNotificationChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        this.setState({ notificationsEnabled: event.target.checked });
    };

    handleAutoConnectChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        this.setState({ autoConnect: event.target.checked });
    };

    handleTemperatureUnitChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
        this.setState({ temperatureUnit: event.target.value as 'celsius' | 'fahrenheit' });
    };

    private renderOperationalNumber = (section: OperationalSettingsSection, field: string, label: string, unit: string, description: string | undefined, step: number) => {
        const value = this.state.operationalDrafts?.[section]?.[field];
        return <SettingsNumberField value={typeof value === 'string' ? value : ''} label={label} unit={unit} description={description} step={step} disabled={this.state.sectionSaving === section} onChange={(next) => this.updateOperationalDraft(section, field, next)}/>;
    };

    private renderSectionAction = (section: OperationalSettingsSection, accessibleLabel?: string, additionalActions?: React.ReactNode) => <>
        {this.state.sectionErrors[section] && <p className="settings-error" role="alert">{this.state.sectionErrors[section]}</p>}
        <div className="settings-actions"><button className="settings-primary" type="button" aria-label={accessibleLabel} disabled={!this.buildSectionPayload(section) || this.state.sectionSaving !== null} onClick={() => this.saveOperationalSettingsSection(section)}>{this.state.sectionSaving === section ? 'Wird gespeichert…' : 'Speichern'}</button>{additionalActions}</div>
    </>;

    private renderOperationalAvailability = (readyMessage = 'Dieser Bereich wird vom Controller nicht unterstützt.') => {
        if (this.state.operationalLoading) return <p role="status">Betriebseinstellungen werden geladen…</p>;
        if (this.state.operationalSettings) return <p role="status">{readyMessage}</p>;
        return <>
            <p className="settings-error" role="alert">{this.state.operationalError}</p>
            <div className="settings-actions">
                <button className="settings-secondary" type="button" onClick={this.loadOperationalSettingsSnapshot}>Erneut versuchen</button>
            </div>
        </>;
    };

    render() {
        const { debug, temperatureSensor, socketConnected } = this.props;
        const { autoConnect, notificationsEnabled, temperatureUnit, statusMessage, pushSupported, pushSubscribed, pushLoading, pushError, pushPermission, soundPlaying, soundError, agitatorSettings, agitatorDraft, pendingAgitatorSnapshot, agitatorLoading, agitatorSaving, agitatorError } = this.state;

        return (
            <main className="settings-page">
                <PageHeader title="Einstellungen" subtitle="Konfiguriere Verhalten und Brausteuerung." />

                {statusMessage && (
                    <div className="settings-message" role="status" aria-live="polite">
                        {statusMessage}
                    </div>
                )}

                <div className="settings-grid app-accordion-group">
                    <SettingsAccordion className="settings-wide" defaultExpanded icon={<TuneOutlinedIcon/>} title="Temperaturregelung"
                        description="Schaltgrenzen für Einmaischwasser und Maische. Gespeicherte Werte gelten ab dem nächsten Brauvorgang.">
                        {this.state.operationalSettings?.temperatureControl && this.state.operationalDrafts ? <>
                            <div className="settings-split settings-temperature-layout">
                                <div className="settings-stack">
                                    <h3>Statische Regelung</h3>
                                    <div className="settings-fields">
                                        {this.renderOperationalNumber('temperatureControl', 'hysteresisWidth', 'Hysteresebreite', 'K', 'Abstand zwischen Ein- und Ausschaltgrenze.', 0.1)}
                                    </div>
                                    <div className="settings-stack">
                                        <h4>Abschaltvorlauf</h4>
                                        <p className="setting-description">Abstand der Ausschaltgrenze zur Solltemperatur.</p>
                                        <div className="settings-fields">
                                            {Object.entries(thermalContexts).map(([field, label]) => <React.Fragment key={field}>
                                                {this.renderOperationalNumber('temperatureControl', field, field === 'waterHoldingLead' ? 'Einmaischwasser halten' : label, 'K', undefined, 0.1)}
                                            </React.Fragment>)}
                                        </div>
                                    </div>
                                    <div className="settings-fields">
                                        {this.renderOperationalNumber('temperatureControl', 'minimumOnSeconds', 'Minimale Einschaltdauer', 's', 'Sicherheitsabschaltungen haben Vorrang.', 1)}
                                        {this.renderOperationalNumber('temperatureControl', 'minimumOffSeconds', 'Minimale Ausschaltdauer', 's', 'Wartezeit vor dem Wiedereinschalten.', 1)}
                                    </div>
                                    {this.state.operationalSettings.temperatureControl.shadowEnabled !== undefined && <div className="settings-stack settings-subsection">
                                        <h3>Adaptive Regelung</h3>
                                        <div className="settings-fields settings-checks">
                                            <label><input type="checkbox" checked={this.state.operationalDrafts.temperatureControl.shadowEnabled === true}
                                                onChange={event => this.updateOperationalDraft('temperatureControl', 'shadowEnabled', event.target.checked)}/> Shadow-Berechnung</label>
                                            <label><input type="checkbox" checked={this.state.operationalDrafts.temperatureControl.adaptiveEnabled === true}
                                                onChange={event => this.updateOperationalDraft('temperatureControl', 'adaptiveEnabled', event.target.checked)}/> Adaptive Abschaltung anfordern</label>
                                        </div>
                                        {this.renderOperationalNumber('temperatureControl', 'maximumAdaptiveLead', 'Maximaler adaptiver Vorlauf', 'K', 'Die Anlage benötigt eine separate Hardware-Freigabe. Bis dahin gilt der statische Vorlauf.', 0.1)}
                                        {this.state.temperatureLearning && <>
                                            <h4>Gültige Heizzyklen</h4>
                                            <dl className="settings-metrics">
                                                {(['WATER_HEATING', 'WATER_HOLDING', 'MASH_HEATING', 'MASH_HOLDING'] as const).map((context, index) =>
                                                    <div key={context}><dt>{['Wasser aufheizen', 'Wasser halten', 'Maische aufheizen', 'Maische halten'][index]}</dt>
                                                        <dd>{this.state.temperatureLearning?.validCycles[context] ?? 0}</dd></div>)}
                                            </dl>
                                            {!this.state.temperatureLearning.durable && <p role="status">Die Lernhistorie ist derzeit nur im Arbeitsspeicher verfügbar.</p>}
                                        </>}
                                        <div><button type="button" className="settings-secondary" disabled={this.state.resettingLearning} onClick={() => void this.loadLearningStatus(true)}>Lernwerte zurücksetzen</button></div>
                                        {this.state.learningError && <p role="alert" className="settings-error">{this.state.learningError}</p>}
                                    </div>}
                                </div>
                                <div className="settings-stack settings-preview-column">
                                    <TemperatureControlPreview draft={this.state.operationalDrafts.temperatureControl}/>
                                    {this.state.temperatureLearning?.model && <ThermalModelSummary model={this.state.temperatureLearning.model}/>}
                                </div>
                            </div>
                            {this.renderSectionAction('temperatureControl', 'Temperaturregelung speichern', <>
                                <button type="button" className="settings-secondary" disabled={this.state.sectionSaving !== null} onClick={() => this.resetThermalDraft(false)}>Gespeicherte Werte übernehmen</button>
                                {this.state.operationalSettings.temperatureControlDefaults && <button type="button" className="settings-secondary" disabled={this.state.sectionSaving !== null} onClick={() => this.resetThermalDraft(true)}>Standardwerte laden</button>}
                            </>)}
                        </> : this.renderOperationalAvailability()}
                    </SettingsAccordion>

                    <SettingsAccordion className="settings-wide" icon={<TuneOutlinedIcon/>} title="Temperaturkalibrierung"
                        description="Wasser ohne Rezept vermessen und Heizzyklen auswerten.">
                        {this.state.operationalSettings?.temperatureControl && socketConnected !== undefined
                            ? <CalibrationPanel socketId={this.props.socketId} realtime={this.props.calibration}
                                ambient={socketConnected && this.props.temperatureSensorsFresh ? this.props.temperatureSensors?.ambient : undefined}
                                sensorSetupInProgress={sensorSetupActive(this.props.temperatureSensors?.setup)}
                                onProfileChange={() => void this.loadLearningStatus()}/>
                            : this.renderOperationalAvailability()}
                    </SettingsAccordion>

                    <section className="settings-diagnostics settings-wide" aria-labelledby="settings-diagnostics-title">
                        <div className="settings-diagnostics-heading"><SensorsOutlinedIcon aria-hidden="true"/><div><h2 id="settings-diagnostics-title">System- und Diagnosestatus</h2><p>Live-Informationen der Brausteuerung (nur lesbar).</p></div></div>
                        <dl className="diagnosis-list">
                            <div><dt>Verbindung</dt><dd>{socketConnected ? 'Verbunden' : 'Nicht aktiv'}</dd></div>
                            <div><dt>Temperatursensor</dt><dd>{socketConnected ? getTemperatureSensorMessage(temperatureSensor) : 'Controllerverbindung nicht aktiv'}</dd></div>
                            <div><dt>Sensor-ID</dt><dd>{temperatureSensor?.sensorId ?? 'Nicht verfügbar'}</dd></div>
                        </dl>
                    </section>

                    <SettingsAccordion icon={<TuneOutlinedIcon/>} title="Temperatursensoren"
                        description="Prozesssensor und optionalen Umgebungssensor zuordnen.">
                        {this.props.temperatureSensors
                            ? <TemperatureSensorSettings snapshot={this.props.temperatureSensors} connected={socketConnected === true && this.props.temperatureSensorsFresh === true}/>
                            : this.renderOperationalAvailability('Noch kein Sensorstatus verfügbar.')}
                    </SettingsAccordion>

                    <SettingsAccordion className="agitator-defaults-card" icon={<TuneOutlinedIcon />} title="Rührwerk" description="Persistente Standardwerte der Brausteuerung.">

                        {agitatorLoading && <p className="agitator-settings-state" role="status">Rührwerk-Standardwerte werden geladen…</p>}
                        {!agitatorLoading && !agitatorSettings && <div className="agitator-settings-state">
                            <p className="settings-error" role="alert">{agitatorError}</p>
                            <button className="settings-secondary" type="button" onClick={this.loadAgitatorSettings}>Erneut versuchen</button>
                        </div>}
                        {agitatorSettings && agitatorDraft && <div className="agitator-defaults-controls">
                            <div className="agitator-default-fields">
                                <SettingsNumberField value={agitatorDraft.speed} label="Geschwindigkeit" unit="%" step={1} min={0} max={100} disabled={agitatorSaving} invalid={this.agitatorValidationError()?.startsWith('Geschwindigkeit')} onChange={(value) => this.changeAgitatorDraft('speed', value)}/>
                                <SettingsNumberField value={agitatorDraft.intervalOnMinutes} label="Laufzeit" unit="min" step={1} min={0} disabled={agitatorSaving} invalid={this.agitatorValidationError()?.startsWith('Laufzeit')} onChange={(value) => this.changeAgitatorDraft('intervalOnMinutes', value)}/>
                                <SettingsNumberField value={agitatorDraft.intervalOffMinutes} label="Pausenzeit" unit="min" step={1} min={0} disabled={agitatorSaving} invalid={this.agitatorValidationError()?.startsWith('Pausenzeit')} onChange={(value) => this.changeAgitatorDraft('intervalOffMinutes', value)}/>
                            </div>
                            {this.agitatorValidationError() && <p className="settings-error" role="alert">{this.agitatorValidationError()}</p>}
                            {pendingAgitatorSnapshot && <div className="settings-warning" role="status">Die Controllerwerte wurden extern geändert. Deine ungespeicherten Eingaben bleiben erhalten.
                                <button className="settings-secondary" type="button" onClick={() => this.adoptAgitatorSettings(pendingAgitatorSnapshot)}>Externe Werte übernehmen</button>
                            </div>}
                            <div className="settings-actions">
                                <button className="settings-primary" type="button" onClick={this.saveAgitatorSettings} disabled={agitatorSaving || Boolean(this.agitatorValidationError()) || !this.isAgitatorDirty()}>{agitatorSaving ? 'Wird gespeichert…' : 'Speichern'}</button>
                            </div>
                            {agitatorError && <p className="settings-error" role="alert">{agitatorError}</p>}
                        </div>}
                    </SettingsAccordion>

                    <SettingsAccordion icon={<WaterDropOutlinedIcon />} title="Wasser" description="Kalibrierung der automatischen Wasserfüllung.">
                        {this.state.operationalDrafts ? <>
                            <div className="operational-fields">
                                {this.renderOperationalNumber('waterFilling', 'pulsesPerLiter', 'Impulse pro Liter', 'Impulse/L', 'Kalibrierwert des Durchflusssensors. Gibt an, wie viele Sensorimpulse einem Liter Wasser entsprechen.', 1)}
                            </div>
                            {this.renderSectionAction('waterFilling')}
                        </> : this.renderOperationalAvailability()}
                    </SettingsAccordion>

                    <SettingsAccordion icon={<VolumeUpOutlinedIcon />} title="Audio" description="Persistente Signaltöne der Brausteuerung.">
                        {this.state.operationalDrafts ? <>
                            <div className="setting-row"><div className="setting-label-group"><label htmlFor="audio-enabled">Lautsprecher</label><span className="setting-description">Akustische Hinweise zentral ein- oder ausschalten.</span></div><label className="settings-toggle"><input id="audio-enabled" type="checkbox" checked={Boolean(this.state.operationalDrafts.audio.enabled)} disabled={this.state.sectionSaving === 'audio'} onChange={(event) => this.updateOperationalDraft('audio', 'enabled', event.target.checked)}/><span aria-hidden="true"/></label></div>
                            <div className="operational-fields">
                                {this.renderOperationalNumber('audio', 'confirmationRepeatSeconds', 'Bestätigung wiederholen alle', 's', 'Intervall für notwendige Benutzerbestätigungen.', 1)}
                                {this.renderOperationalNumber('audio', 'alarmRepeatSeconds', 'Alarm wiederholen alle', 's', 'Intervall für wiederholte Alarmtöne.', 1)}
                            </div>
                            <div className="settings-actions"><button className="settings-secondary" type="button" disabled={soundPlaying !== null} onClick={() => this.handleSoundTest(SoundType.CONFIRMATION)}>{soundPlaying === SoundType.CONFIRMATION ? 'Wird abgespielt…' : 'Testton abspielen'}</button></div>
                            {soundError && <p className="settings-error" role="alert">{soundError}</p>}
                            {this.renderSectionAction('audio')}
                        </> : this.renderOperationalAvailability()}
                    </SettingsAccordion>

                    <SettingsAccordion className="safety-accordion" icon={<HealthAndSafetyOutlinedIcon />} title="Heizung / Sicherheit" description="Safety-Erkennung nach dem Abschalten der Heizung – keine Temperaturregelung.">
                        {this.state.operationalDrafts ? <>
                            <div className="operational-fields">
                                {this.renderOperationalNumber('heaterSafety', 'offGracePeriodSeconds', 'Nachlaufzeit nach Heizung AUS', 's', 'Zeitraum nach dem Abschalten, in dem ein weiterer Temperaturanstieg durch gespeicherte Wärme noch als normal gilt.', 1)}
                                {this.renderOperationalNumber('heaterSafety', 'maxOffTemperatureRise', 'Erlaubter Temperaturanstieg', '°C', 'Maximal erlaubter Temperaturanstieg gegenüber der Temperatur beim Abschalten der Heizung.', 0.1)}
                                {this.renderOperationalNumber('heaterSafety', 'riseObservationWindowSeconds', 'Beobachtungszeit', 's', 'Zeitraum, über den ein weiterer Temperaturanstieg bestätigt werden muss, bevor ein Safety-Alarm ausgelöst wird.', 1)}
                            </div>
                            {this.renderSectionAction('heaterSafety')}
                        </> : this.renderOperationalAvailability()}
                    </SettingsAccordion>

                    <SettingsAccordion className="advanced-accordion" icon={<TuneOutlinedIcon />} title="Erweitert" description="Hardware- und Prozess-Safety-Werte für Service und Betrieb.">
                        {this.state.operationalDrafts ? <>
                            <h3>Wasserfüllung</h3><div className="operational-fields">
                                {this.renderOperationalNumber('waterFilling', 'sensorStartDelaySeconds', 'Startverzögerung Impulszählung', 's', 'Verzögerung nach dem Öffnen des Wasserventils, bevor die Impulszählung beginnt. Dadurch werden Schaltimpulse des Ventils nicht als Wassermenge gezählt.', 0.1)}
                            </div>
                            <h3>Prozess-Safety</h3><div className="operational-fields">
                                {this.renderOperationalNumber('processSafety', 'heatingTimeoutMinutes', 'Maximale Aufheizzeit', 'min', 'Maximale Zeit, in der eine Zieltemperatur erreicht werden muss. 0 deaktiviert das Timeout.', 1)}
                                {this.renderOperationalNumber('processSafety', 'confirmationTimeoutMinutes', 'Maximale Wartezeit auf Bestätigung', 'min', 'Maximale Zeit für notwendige Benutzerbestätigungen während des Brauprozesses. 0 bedeutet keine Zeitbegrenzung.', 1)}
                            </div>
                            {this.renderSectionAction('processSafety')}
                            <p className="settings-warning">Die Startverzögerung gehört zur Wasser-Section und wird gemeinsam mit „Impulse pro Liter“ gespeichert.</p>
                        </> : this.renderOperationalAvailability()}
                    </SettingsAccordion>

                    <FermentationNotificationSettings onSaved={() => this.setState({statusMessage: 'Gärungsbenachrichtigungen gespeichert.'})}/>

                    <SettingsAccordion icon={<PaletteOutlinedIcon />} title="Oberfläche" description="Darstellung und Funktionsumfang dieses Browsers.">

                        <div className="setting-block">
                            <div className="setting-label-group">
                                <span className="setting-label">UI-Modus</span>
                                <span className="setting-description">Desktop bietet die vollständige Verwaltung, Brausteuerung konzentriert sich auf den laufenden Sud.</span>
                            </div>
                            <div className="settings-segmented" aria-label="UI-Modus">
                                <button className={getUiMode() === UiMode.DESKTOP ? 'active' : ''} type="button" aria-pressed={getUiMode() === UiMode.DESKTOP} onClick={() => this.handleUiModeChange(UiMode.DESKTOP)}>Desktop</button>
                                <button className={getUiMode() === UiMode.CONTROLLER ? 'active' : ''} type="button" aria-pressed={getUiMode() === UiMode.CONTROLLER} onClick={() => this.handleUiModeChange(UiMode.CONTROLLER)}>Brausteuerung</button>
                            </div>
                        </div>

                    </SettingsAccordion>

                    <SettingsAccordion icon={<PrecisionManufacturingOutlinedIcon />} title="Brausteuerung" description="Verbindung, Messwerte und Werkzeuge für den Brauprozess.">

                        <div className="setting-row">
                            <div className="setting-label-group">
                                <label htmlFor="debug-mode">Debug-Modus</label>
                                <span className="setting-description">Zeigt zusätzliche Funktionen für Entwicklung und Tests.</span>
                            </div>
                            <label className="settings-toggle">
                                <input id="debug-mode" type="checkbox" checked={debug} onChange={(event) => this.props.setDebug(event.target.checked)} />
                                <span aria-hidden="true"></span>
                            </label>
                        </div>
                        <div className="setting-row">
                            <div className="setting-label-group">
                                <label htmlFor="autoconnect">Automatisch verbinden</label>
                                <span className="setting-description">Verbindung beim Start herstellen.</span>
                            </div>
                            <label className="settings-toggle">
                                <input id="autoconnect" type="checkbox" checked={autoConnect} onChange={this.handleAutoConnectChange} />
                                <span aria-hidden="true"></span>
                            </label>
                        </div>
                        <div className="setting-row">
                            <div className="setting-label-group">
                                <label htmlFor="temperature-unit">Temperatureinheit</label>
                                <span className="setting-description">Einheit für angezeigte Messwerte.</span>
                            </div>
                            <select id="temperature-unit" className="settings-select" value={temperatureUnit} onChange={this.handleTemperatureUnitChange}>
                                <option value="celsius">Celsius °C</option>
                                <option value="fahrenheit">Fahrenheit °F</option>
                            </select>
                        </div>

                        {debug && <div className="sound-tools">
                            <div className="sound-tools-header">
                                <h3>Soundtests</h3>
                                <p>Signaltöne der Brausteuerung prüfen.</p>
                            </div>
                            {soundError && <p className="settings-error" role="alert">{soundError}</p>}
                            <div className="sound-list">
                                {SOUND_TYPES.map((sound) => (
                                    <div className="sound-row" key={sound}>
                                        <span>{SOUND_LABELS[sound]}</span>
                                        <button className="settings-secondary sound-test-button" type="button" onClick={() => this.handleSoundTest(sound)} disabled={soundPlaying !== null} aria-label={`${SOUND_LABELS[sound]} testen`}>
                                            {soundPlaying === sound ? 'Wird abgespielt…' : 'Testen'}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>}
                    </SettingsAccordion>

                    <SettingsAccordion icon={<NotificationsNoneOutlinedIcon />} title="Benachrichtigungen" description="Systemmeldungen und Hinweise aus der Brausteuerung.">
                        <div className="setting-row">
                            <div className="setting-label-group">
                                <label htmlFor="notifications">Systemmeldungen</label>
                                <span className="setting-description">Hinweise direkt in der Statusleiste anzeigen.</span>
                            </div>
                            <label className="settings-toggle">
                                <input id="notifications" type="checkbox" checked={notificationsEnabled} onChange={this.handleNotificationChange} />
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
                                <div><dt>Berechtigung</dt><dd>{this.permissionLabel}</dd></div>
                                <div><dt>Subscription</dt><dd>{pushSubscribed ? 'Verbunden' : 'Nicht verbunden'}</dd></div>
                            </dl>
                            {pushPermission === 'denied' && <p className="settings-warning">Die Berechtigung ist blockiert. Bitte Push in den Browser- oder App-Einstellungen wieder erlauben.</p>}
                            {pushError && <p className="settings-error" role="alert">{pushError}</p>}
                            <div className="settings-actions">
                                <button className="settings-primary" type="button" onClick={this.handlePushToggle} disabled={!pushSupported || pushLoading || pushPermission === 'denied'}>
                                    {pushSubscribed ? 'Push-Benachrichtigungen deaktivieren' : 'Push-Benachrichtigungen aktivieren'}
                                </button>
                                <button className="settings-secondary" type="button" onClick={this.handlePushTest} disabled={!pushSubscribed || pushLoading}>Testnachricht senden</button>
                            </div>
                        </div>
                    </SettingsAccordion>
                </div>

            </main>
        );
    }
}
