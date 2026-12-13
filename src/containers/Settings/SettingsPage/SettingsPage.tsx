import {SystemServicesSettings} from '../components/SystemServicesSettings/SystemServicesSettings';
import React from 'react';
import './SettingsPage.css';
import {PushService, getPermissionState, isPushSupported} from '../../../utils/pushService';
import {AudioRepository} from '../../../repositorys/AudioRepository';
import {SoundType} from '../../../enums/eSoundType';
import {UiMode} from '../../../enums/eUiMode';
import {getUiMode, setUiMode} from '../../../utils/uiMode';
import {AgitatorSettings} from '../../../model/AgitatorSettings';
import {AgitatorSettingsRepository} from '../../../repositorys/AgitatorSettingsRepository';
import {OperationalSettings, OperationalSettingsSection, TemperatureLearningStatus} from '../../../model/OperationalSettings';
import {OperationalSettingsRepository} from '../../../repositorys/OperationalSettingsRepository';
import {TemperatureSensorRealtimeState} from '../../../model/RealtimeControllerState';
import {ControllerSection, ControllerSectionStatus, DEFAULT_CONTROLLER_STATUS_MESSAGES} from '../components/ControllerSection/ControllerSection';
import {classifyLoadFailure, createOperationalDrafts, dirtySections, InvalidResponseError, normalizeOperationalSettings, OperationalDrafts, OperationalFailure, OperationalInvalid, thermalDraft} from './operationalSettingsState';
import {FermentationNotificationSettings} from '../components/FermentationNotificationSettings/FermentationNotificationSettings';
import {CalibrationSession, calibrationTerminal} from '../../../model/ThermalCalibration';
import {TemperatureSensorSettings} from './TemperatureSensorSettings';
import {sensorSetupActive, TemperatureSensorsSnapshot} from '../../../model/TemperatureSensors';
import {LazyView} from '../../../components/ViewBoundary';
import {SettingsLayout} from '../Navigation/SettingsLayout';
import {SettingsActionBar, SettingsFieldGroup, SettingsStatus} from '../components/SettingsSection';
import {AppearanceSettings, DeveloperSettings, NotificationSettings, SystemDiagnostics} from '../Sections/GeneralSections';
import {AgitatorDraft, AgitatorSettingsSection} from '../Sections/AgitatorSettingsSection';
import {OperationalSection} from '../Sections/OperationalSection';
import {SoundTests} from '../Sections/SoundTests';
import {invalidOperationalNumber} from '../state/operationalFields';
import {formatPushError, PushFeedback, PushSubscriptionState} from '../state/pushFeedback';
import {getSettingsArea, isSettingsPath, settingsPaths, SettingsArea} from '../../../utils/settingsRoutes';
import {pushAppPath} from '../../../utils/viewRoutes';
import {confirmLeavingSettings, registerSettingsLeaveGuard} from '../../../utils/settingsLeaveGuard';

const loadTemperatureControl = () => import('../Sections/TemperatureControlSection');
const loadCalibration = () => import('./CalibrationPanel');

type FormStatus = {dirty: boolean; busy?: boolean; error?: boolean; active?: boolean; loading?: boolean};

export const SENSOR_SNAPSHOT_TIMEOUT_MS = 10000;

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
    area: SettingsArea;
    formStatuses: Partial<Record<SettingsArea, FormStatus>>;
    autoConnect: boolean;
    notificationsEnabled: boolean;
    temperatureUnit: 'celsius' | 'fahrenheit';
    statusMessage: string | null;
    pushSupported: boolean;
    pushPermission: NotificationPermission;
    pushSubscription: PushSubscriptionState;
    pushLoading: boolean;
    pushError: PushFeedback | null;
    soundPlaying: SoundType | null;
    soundError: string | null;
    agitatorSettings?: AgitatorSettings;
    agitatorDraft?: AgitatorDraft;
    pendingAgitatorSnapshot?: AgitatorSettings;
    agitatorLoading: boolean;
    agitatorSaving: boolean;
    agitatorError: string | null;
    agitatorStale: boolean;
    agitatorFailure: OperationalFailure | null;
    operationalSettings?: Partial<OperationalSettings>;
    operationalDrafts?: OperationalDrafts;
    operationalLoading: boolean;
    operationalRefreshing: boolean;
    operationalStale: boolean;
    operationalFailure: OperationalFailure | null;
    operationalInvalid: OperationalInvalid;
    thermalUnsupported: boolean;
    sensorSnapshotTimedOut: boolean;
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

        const pushSupported = isPushSupported();
        this.state = {
            area: getSettingsArea(window.location.pathname),
            formStatuses: {},
            autoConnect: true,
            notificationsEnabled: false,
            temperatureUnit: 'celsius',
            statusMessage: null,
            pushSupported,
            pushPermission: getPermissionState(),
            pushSubscription: pushSupported ? 'checking' : 'unknown',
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
            agitatorStale: false,
            agitatorFailure: null,
            operationalSettings: undefined,
            operationalDrafts: undefined,
            operationalLoading: true,
            operationalRefreshing: false,
            operationalStale: false,
            operationalFailure: null,
            operationalInvalid: {},
            thermalUnsupported: false,
            sensorSnapshotTimedOut: false,
            sectionSaving: null,
            operationalError: null,
            sectionErrors: {},
        };
    }

    private soundRequestActive = false;
    private agitatorInFlight = false;
    private agitatorReloadQueued = false;
    private agitatorVersion = 0;
    private operationalInFlight = false;
    private operationalReloadQueued = false;
    private operationalVersion = 0;
    private sensorTimer?: ReturnType<typeof setTimeout>;
    private isMountedComponent = false;
    private unregisterLeaveGuard?: () => void;

    private hasPendingChanges = () => this.isAgitatorDirty() || this.state.agitatorSaving
        || this.state.sectionSaving !== null
        || dirtySections(this.state.operationalSettings, this.state.operationalDrafts).length > 0
        || Object.values(this.state.formStatuses).some(form => form.dirty || form.busy);

    private protectUnload = (event: BeforeUnloadEvent) => {
        if (this.hasPendingChanges()) {
            event.preventDefault();
            event.returnValue = '';
        }
    };

    private handlePopState = () => {
        if (isSettingsPath(window.location.pathname)) this.setState({area: getSettingsArea(window.location.pathname)});
    };

    private selectArea = (area: SettingsArea) => {
        if (area === this.state.area) return;
        pushAppPath(settingsPaths[area]);
        this.setState({area, statusMessage: null});
    };

    private reportStatus = (area: SettingsArea, status: FormStatus) => {
        this.setState(state => ({
            formStatuses: {...state.formStatuses, [area]: status},
        }));
    };

    private reportCalibration = (status: FormStatus) => this.reportStatus('calibration', status);
    private reportSensors = (status: FormStatus) => this.reportStatus('sensors', status);
    private reportFermentation = (status: FormStatus) => this.reportStatus('fermentation', status);
    private reportServices = (status: FormStatus) => this.reportStatus('services', status);
    private reportServicesSaved = () => this.setState({statusMessage: 'Systemdienste gespeichert.'});
    private reportFermentationSaved = () => this.setState({statusMessage: 'Gärungsbenachrichtigungen gespeichert.'});
    private refreshLearning = () => { void this.loadLearningStatus(); };
    private resetLearning = () => { void this.loadLearningStatus(true); };
    private changeThermalDraft = (field: string, value: string | boolean) => this.updateOperationalDraft('temperatureControl', field, value);


    private setStateWhileMounted<K extends keyof SettingsPageState>(state: Pick<SettingsPageState, K>): void {
        if (this.isMountedComponent) {
            this.setState(state);
        }
    }

    componentDidMount() {
        this.isMountedComponent = true;
        this.unregisterLeaveGuard = registerSettingsLeaveGuard(this.hasPendingChanges);
        window.addEventListener('popstate', this.handlePopState);
        this.refreshPushState();
        void this.loadAgitatorSettings();
        void this.loadOperationalSettingsSnapshot();
        this.syncSensorSnapshotTimer();
    }

    componentWillUnmount() {
        this.isMountedComponent = false;
        this.clearSensorTimer();
        this.unregisterLeaveGuard?.();
        window.removeEventListener('beforeunload', this.protectUnload);
        window.removeEventListener('popstate', this.handlePopState);
    }

    private clearSensorTimer() {
        if (this.sensorTimer !== undefined) clearTimeout(this.sensorTimer);
        this.sensorTimer = undefined;
    }

    /** Waits a bounded time for the first temperatureSensors snapshot of a connection; a late snapshot is still adopted. */
    private syncSensorSnapshotTimer(previous?: SettingsPageProps) {
        const waiting = this.props.socketConnected === true && !this.props.temperatureSensors;
        const reconnected = previous !== undefined && previous.socketConnected !== true && this.props.socketConnected === true;
        if (!waiting) {
            this.clearSensorTimer();
            if (this.state.sensorSnapshotTimedOut) this.setState({sensorSnapshotTimedOut: false});
            return;
        }
        if (reconnected) {
            this.clearSensorTimer();
            if (this.state.sensorSnapshotTimedOut) this.setState({sensorSnapshotTimedOut: false});
        }
        if (this.sensorTimer === undefined && !this.state.sensorSnapshotTimedOut) {
            this.sensorTimer = setTimeout(() => {
                this.sensorTimer = undefined;
                this.setStateWhileMounted({sensorSnapshotTimedOut: true});
            }, SENSOR_SNAPSHOT_TIMEOUT_MS);
        }
    }

    componentDidUpdate(previousProps: SettingsPageProps) {
        if (this.hasPendingChanges()) window.addEventListener('beforeunload', this.protectUnload);
        else window.removeEventListener('beforeunload', this.protectUnload);
        if (previousProps.socketConnected !== this.props.socketConnected || Boolean(previousProps.temperatureSensors) !== Boolean(this.props.temperatureSensors)) {
            this.syncSensorSnapshotTimer(previousProps);
        }
        const wasConnected = previousProps.socketConnected;
        const isConnected = this.props.socketConnected;
        if (wasConnected === true && isConnected === false) {
            // The HTTP API may still be reachable; probe it, but never show the old values as current meanwhile.
            this.setState({operationalStale: true, agitatorStale: true});
            void this.loadAgitatorSettings();
            void this.loadOperationalSettingsSnapshot();
        } else if (wasConnected === false && isConnected === true) {
            void this.loadAgitatorSettings();
            void this.loadOperationalSettingsSnapshot();
        }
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
        if (this.agitatorInFlight) {
            this.agitatorReloadQueued = true;
            return;
        }
        this.agitatorInFlight = true;
        const version = this.agitatorVersion;
        if (!this.state.agitatorSettings) this.setStateWhileMounted({agitatorLoading: true, agitatorError: null, agitatorFailure: null});
        try {
            const settings = await AgitatorSettingsRepository.get();
            if (!this.isMountedComponent) return;
            if (version !== this.agitatorVersion) {
                this.agitatorReloadQueued = true;
                return;
            }
            if (!settings || typeof settings.speed !== 'number' || typeof settings.intervalOnMinutes !== 'number' || typeof settings.intervalOffMinutes !== 'number') {
                throw new InvalidResponseError('invalid agitator defaults');
            }
            if (this.isAgitatorDirty()) {
                this.setState({pendingAgitatorSnapshot: settings, agitatorLoading: false, agitatorStale: false, agitatorFailure: null, agitatorError: null});
            } else {
                this.setState({agitatorSettings: settings, agitatorDraft: this.draftFor(settings), pendingAgitatorSnapshot: undefined, agitatorLoading: false, agitatorStale: false, agitatorFailure: null, agitatorError: null});
            }
        } catch (error) {
            if (this.isMountedComponent) this.setState((state) => ({
                agitatorLoading: false,
                agitatorStale: Boolean(state.agitatorSettings),
                agitatorFailure: classifyLoadFailure(error),
                agitatorError: 'Rührwerk-Standardwerte konnten nicht geladen werden.',
            }));
        } finally {
            this.agitatorInFlight = false;
            if (this.agitatorReloadQueued && this.isMountedComponent) {
                this.agitatorReloadQueued = false;
                void this.loadAgitatorSettings();
            }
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
        if (!draft || validationError || this.state.agitatorSaving || this.state.agitatorStale || !this.isAgitatorDirty()) return;
        const settings: AgitatorSettings = {
            speed: Number(draft.speed),
            intervalOnMinutes: Number(draft.intervalOnMinutes),
            intervalOffMinutes: Number(draft.intervalOffMinutes),
        };
        this.agitatorVersion += 1;
        this.setState({agitatorSaving: true, agitatorError: null});
        try {
            const confirmed = await AgitatorSettingsRepository.update(settings);
            this.agitatorVersion += 1;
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

    private resetOperationalDraft = (section: OperationalSettingsSection, defaults = false) => {
        this.setState(state => {
            const source = defaults ? state.operationalSettings?.temperatureControlDefaults : state.operationalSettings?.[section];
            return source && state.operationalDrafts ? {
                operationalDrafts: {...state.operationalDrafts, [section]: thermalDraft(source)},
                sectionErrors: {...state.sectionErrors, [section]: undefined},
            } : null;
        });
    };

    loadOperationalSettingsSnapshot = async () => {
        if (this.operationalInFlight) {
            this.operationalReloadQueued = true;
            return;
        }
        this.operationalInFlight = true;
        const version = this.operationalVersion;
        this.setStateWhileMounted({operationalLoading: !this.state.operationalSettings, operationalRefreshing: Boolean(this.state.operationalSettings), operationalError: null});
        try {
            const normalized = normalizeOperationalSettings(await OperationalSettingsRepository.get());
            if (!this.isMountedComponent) return;
            if (!normalized) throw new InvalidResponseError('invalid operational settings');
            const {settings, invalid} = normalized;
            if (version !== this.operationalVersion) {
                // A save completed while this response was in flight; it may predate the confirmed values.
                this.operationalReloadQueued = true;
                return;
            }
            this.setState((state) => {
                const fresh = createOperationalDrafts(settings);
                const previous = createOperationalDrafts(state.operationalSettings ?? {});
                const drafts: OperationalDrafts = {...fresh};
                const baseline = {...settings};
                const editedSections = dirtySections(state.operationalSettings, state.operationalDrafts);
                for (const section of editedSections) {
                    const previousDraft = state.operationalDrafts![section]!;
                    const freshDraft = fresh[section];
                    if (freshDraft) {
                        const edits = Object.entries(previousDraft).filter(([field, value]) =>
                            field in freshDraft && value !== previous[section]?.[field]);
                        drafts[section] = {...freshDraft, ...Object.fromEntries(edits)};
                    } else {
                        // Remember a draft and its baseline through temporary missing or invalid responses.
                        // Only sections confirmed by this response become editable.
                        Object.assign(baseline, {[section]: state.operationalSettings?.[section]});
                        drafts[section] = previousDraft;
                    }
                }
                return {
                    operationalSettings: baseline, operationalDrafts: drafts, operationalLoading: false, operationalRefreshing: false,
                    operationalStale: false, operationalFailure: null, operationalError: null, operationalInvalid: invalid,
                    thermalUnsupported: !settings.temperatureControl && !invalid.temperatureControl,
                    statusMessage: editedSections.length > 0
                        ? 'Controllerwerte aktualisiert. Ungespeicherte Eingaben bleiben erhalten.' : state.statusMessage,
                };
            });
            if (settings.temperatureControl?.shadowEnabled !== undefined) void this.loadLearningStatus();
        } catch (error) {
            if (this.isMountedComponent) this.setState((state) => ({
                operationalLoading: false,
                operationalRefreshing: false,
                operationalStale: Boolean(state.operationalSettings),
                operationalFailure: classifyLoadFailure(error),
                operationalError: 'Betriebseinstellungen konnten nicht geladen werden.',
            }));
        } finally {
            this.operationalInFlight = false;
            if (this.operationalReloadQueued && this.isMountedComponent) {
                this.operationalReloadQueued = false;
                void this.loadOperationalSettingsSnapshot();
            }
        }
    };

    private loadLearningStatus = async (reset = false) => {
        if (this.state.resettingLearning) return;
        if (reset && this.operationalSectionStatus('temperatureControl') !== 'ready') return;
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
            else if (!value.trim() || invalidOperationalNumber(section, field, Number(value))) return null;
            else payload[field] = Number(value);
        }
        return payload as unknown as OperationalSettings[OperationalSettingsSection];
    };

    saveOperationalSettingsSection = async (section: OperationalSettingsSection) => {
        const payload = this.buildSectionPayload(section);
        if (!payload || this.state.sectionSaving || this.operationalSectionStatus(section) !== 'ready' || !this.isOperationalDirty(section)) return;
        this.operationalVersion += 1;
        this.setState({sectionSaving: section, sectionErrors: {...this.state.sectionErrors, [section]: undefined}});
        try {
            const confirmed = await OperationalSettingsRepository.updateSection(section, payload as any);
            this.operationalVersion += 1;
            if (this.isMountedComponent) this.setState((state) => state.operationalSettings && state.operationalDrafts ? ({
                operationalSettings: {...state.operationalSettings, [section]: confirmed},
                operationalDrafts: {...state.operationalDrafts, [section]: createOperationalDrafts({...state.operationalSettings, [section]: confirmed})[section]},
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
                pushSubscription: 'unknown',
            });
            return;
        }

        this.setStateWhileMounted({pushSupported, pushSubscription: 'checking'});
        try {
            const subscription = await PushService.getSubscription();
            this.setStateWhileMounted({
                pushSupported,
                pushPermission: getPermissionState(),
                pushSubscription: subscription ? 'subscribed' : 'unsubscribed',
                pushError: null,
            });
        } catch (error) {
            this.setStateWhileMounted({
                pushSupported,
                pushPermission: getPermissionState(),
                pushSubscription: 'unknown',
                pushError: formatPushError(error),
            });
        }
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
        const unsubscribing = this.state.pushSubscription === 'subscribed';
        this.setState({ pushLoading: true, pushError: null, statusMessage: null });
        try {
            if (unsubscribing) {
                await PushService.unsubscribe();
                this.setStateWhileMounted({ statusMessage: 'Push-Benachrichtigungen deaktiviert.' });
            } else {
                await PushService.subscribe();
                this.setStateWhileMounted({ statusMessage: 'Push-Benachrichtigungen aktiviert.' });
            }
            if (this.isMountedComponent) await this.refreshPushState();
        } catch (error) {
            if (unsubscribing && this.isMountedComponent) await this.refreshPushState();
            this.setStateWhileMounted({
                pushError: formatPushError(error),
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
            this.setStateWhileMounted({ pushError: formatPushError(error) });
        } finally {
            this.setStateWhileMounted({ pushLoading: false });
        }
    };

    handleUiModeChange = (nextMode: UiMode) => {
        if (nextMode === getUiMode() || !confirmLeavingSettings()) return;
        window.removeEventListener('beforeunload', this.protectUnload);
        setUiMode(nextMode);
        window.location.reload();
    };

    handleSoundTest = async (sound: SoundType) => {
        if (this.soundRequestActive || this.operationalSectionStatus('audio') !== 'ready') {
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

    handleNotificationChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        this.setState({ notificationsEnabled: event.target.checked });
    };

    handleAutoConnectChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        this.setState({ autoConnect: event.target.checked });
    };

    handleTemperatureUnitChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
        this.setState({ temperatureUnit: event.target.value as 'celsius' | 'fahrenheit' });
    };

    private operationalSectionStatus = (section: OperationalSettingsSection): ControllerSectionStatus => {
        const {operationalSettings, operationalDrafts, operationalLoading, operationalStale, operationalFailure} = this.state;
        if (this.state.operationalInvalid[section]) return 'error';
        if (section === 'temperatureControl' && this.state.thermalUnsupported) return 'unsupported';
        if (operationalSettings?.[section] && operationalDrafts?.[section]) return operationalStale ? 'stale' : 'ready';
        if (operationalLoading) return 'loading';
        return operationalFailure ?? 'unavailable';
    };

    private failureMessage = (status: ControllerSectionStatus, loadError: string | null): string | undefined => {
        if (!loadError || (status !== 'unavailable' && status !== 'error' && status !== 'stale')) return undefined;
        return `${loadError} ${DEFAULT_CONTROLLER_STATUS_MESSAGES[status]}`;
    };

    private isOperationalDirty = (section: OperationalSettingsSection) =>
        dirtySections(this.state.operationalSettings, this.state.operationalDrafts).includes(section);

    private withControllerStatus = (section: OperationalSettingsSection, children: React.ReactNode) => {
        const status = this.operationalSectionStatus(section);
        const message = this.state.operationalInvalid[section]
            ? 'Die Antwort der Steuerung für diesen Bereich ist unvollständig oder ungültig. Bearbeiten und Speichern sind deaktiviert.'
            : this.failureMessage(status, this.state.operationalError);
        return <ControllerSection status={status} message={message} onRetry={this.loadOperationalSettingsSnapshot}
            retrying={this.state.operationalLoading || this.state.operationalRefreshing}>{children}</ControllerSection>;
    };

    private operationalActions = (section: OperationalSettingsSection, accessibleLabel?: string) => {
        const dirty = this.isOperationalDirty(section);
        const ready = this.operationalSectionStatus(section) === 'ready';
        const saving = this.state.sectionSaving === section;
        const valid = Boolean(this.buildSectionPayload(section));
        return <SettingsActionBar dirty={dirty} error={this.state.sectionErrors[section]}>
            {dirty && ready && !valid && <p className="settings-warning" role="status">Bitte gültige Werte eingeben, bevor gespeichert werden kann.</p>}
            <button type="button" className="settings-secondary" disabled={!dirty || saving}
                onClick={() => this.resetOperationalDraft(section)}>
                {section === 'temperatureControl' ? 'Gespeicherte Werte übernehmen' : 'Änderungen verwerfen'}
            </button>
            {section === 'temperatureControl' && this.state.operationalSettings?.temperatureControlDefaults &&
                <button type="button" className="settings-secondary" disabled={saving}
                    onClick={() => this.resetOperationalDraft(section, true)}>Standardwerte laden</button>}
            <button className="settings-primary" type="button" aria-label={accessibleLabel}
                disabled={!ready || !dirty || !valid || this.state.sectionSaving !== null}
                onClick={() => void this.saveOperationalSettingsSection(section)}>{saving ? 'Wird gespeichert…' : 'Speichern'}</button>
        </SettingsActionBar>;
    };

    private renderOperational = (section: Exclude<OperationalSettingsSection, 'temperatureControl'>, title?: string, saveLabel?: string) =>
        <SettingsFieldGroup title={title}>
            {this.withControllerStatus(section, <OperationalSection section={section}
                draft={this.state.operationalDrafts?.[section]} disabled={this.state.sectionSaving === section}
                update={this.updateOperationalDraft} actions={this.operationalActions(section, saveLabel)}/>)}
        </SettingsFieldGroup>;

    render() {
        const {debug, setDebug, socketConnected, socketId, temperatureSensor, temperatureSensors, temperatureSensorsFresh, calibration} = this.props;
        const state = this.state;
        const {operationalSettings, operationalDrafts, agitatorSettings, pendingAgitatorSnapshot} = state;
        const agitatorStatus: ControllerSectionStatus = agitatorSettings && state.agitatorDraft ? (state.agitatorStale ? 'stale' : 'ready')
            : state.agitatorLoading ? 'loading' : state.agitatorFailure ?? 'unavailable';
        const thermalStatus = this.operationalSectionStatus('temperatureControl');
        const calibrationStatus = thermalStatus === 'ready' && !socketConnected ? 'unavailable' : thermalStatus;
        const sensorStatus: ControllerSectionStatus = !temperatureSensors
            ? (socketConnected && !state.sensorSnapshotTimedOut ? 'loading' : 'unavailable')
            : socketConnected && temperatureSensorsFresh ? 'ready' : 'stale';
        const sensorMessage = sensorStatus === 'loading' ? 'Der Sensorstatus der Steuerung wird erwartet…'
            : sensorStatus === 'unavailable' && state.sensorSnapshotTimedOut
                ? 'Die Steuerung hat noch keinen Sensorstatus gesendet. Ein später eintreffender Status wird automatisch übernommen.'
                : undefined;
        const calibrationMessage = thermalStatus === 'ready' && !socketConnected
            ? 'Für die Kalibrierung ist die Live-Verbindung zur Steuerung erforderlich. Es kann keine Kalibrierung gestartet werden.'
            : this.failureMessage(thermalStatus, state.operationalError);
        const sectionStatuses = (section: OperationalSettingsSection): SettingsStatus[] => [
            this.operationalSectionStatus(section),
            ...(this.isOperationalDirty(section) ? ['dirty' as const] : []),
            ...(state.sectionErrors[section] ? ['error' as const] : []),
        ];
        const statuses: Partial<Record<SettingsArea, SettingsStatus[]>> = {
            status: [socketConnected ? 'ready' : 'unavailable'],
            notifications: [!state.pushSupported ? 'unsupported' : state.pushError ? 'error' : state.pushLoading || state.pushSubscription === 'checking' ? 'loading' : 'ready'],
            temperatureControl: sectionStatuses('temperatureControl'),
            calibration: [calibrationStatus, ...(calibration && !calibrationTerminal(calibration.phase) ? ['active' as const] : [])],
            sensors: [sensorStatus],
            agitator: [agitatorStatus, ...(this.isAgitatorDirty() ? ['dirty' as const] : []),
                ...(state.agitatorError && agitatorStatus === 'ready' ? ['error' as const] : [])],
            waterFilling: sectionStatuses('waterFilling'),
            safety: [...sectionStatuses('heaterSafety'), ...sectionStatuses('processSafety')],
            audio: [...sectionStatuses('audio'), ...(state.soundError ? ['error' as const] : [])],
        };
        for (const [area, form] of Object.entries(state.formStatuses) as [SettingsArea, FormStatus][]) {
            const indicators = statuses[area] ?? [];
            if (form.loading) indicators.push('loading');
            if (form.error) indicators.push('error');
            if (form.dirty) indicators.push('dirty');
            if (form.active) indicators.push('active');
            statuses[area] = indicators;
        }
        for (const area of Object.keys(statuses) as SettingsArea[]) {
            statuses[area] = Array.from(new Set(statuses[area]?.filter(status => status !== 'ready')));
        }

        return <SettingsLayout active={state.area} select={this.selectArea} message={state.statusMessage}
            statuses={statuses} renderArea={area => {
                switch (area) {
                    case 'appearance':
                        return <AppearanceSettings temperatureUnit={state.temperatureUnit} changeUnit={this.handleTemperatureUnitChange} changeMode={this.handleUiModeChange}/>;
                    case 'notifications':
                        return <NotificationSettings notificationsEnabled={state.notificationsEnabled} changeNotifications={this.handleNotificationChange}
                            pushSubscription={state.pushSubscription} pushSupported={state.pushSupported} pushLoading={state.pushLoading}
                            pushPermission={state.pushPermission} permissionLabel={this.permissionLabel} pushError={state.pushError}
                            togglePush={this.handlePushToggle} testPush={this.handlePushTest} refreshPush={this.refreshPushState}/>;
                    case 'status':
                        return <SystemDiagnostics socketConnected={socketConnected} temperatureSensor={temperatureSensor}
                            autoConnect={state.autoConnect} changeAutoConnect={this.handleAutoConnectChange}/>;
                    case 'temperatureControl':
                        return this.withControllerStatus('temperatureControl', operationalDrafts?.temperatureControl &&
                            <LazyView view="Temperaturregelung" load={loadTemperatureControl} viewProps={{
                                draft: operationalDrafts.temperatureControl,
                                adaptiveSupported: operationalSettings?.temperatureControl?.shadowEnabled !== undefined,
                                learning: state.temperatureLearning, resettingLearning: state.resettingLearning, learningError: state.learningError,
                                resetLearning: this.resetLearning, update: this.changeThermalDraft, saving: state.sectionSaving === 'temperatureControl',
                                actions: this.operationalActions('temperatureControl', 'Temperaturregelung speichern'),
                            }}/>);
                    case 'calibration':
                        return <ControllerSection status={calibrationStatus} message={calibrationMessage}
                            hideContentWhenStale keepMounted onRetry={this.loadOperationalSettingsSnapshot}
                            retrying={state.operationalLoading || state.operationalRefreshing}>
                            <LazyView view="Temperaturkalibrierung" load={loadCalibration} viewProps={{
                                available: calibrationStatus === 'ready', socketId, realtime: calibration,
                                ambient: socketConnected && temperatureSensorsFresh ? temperatureSensors?.ambient : undefined,
                                process: socketConnected && temperatureSensorsFresh ? temperatureSensors?.process : undefined,
                                sensorSetupInProgress: sensorSetupActive(temperatureSensors?.setup),
                                onProfileChange: this.refreshLearning, onStatusChange: this.reportCalibration,
                            }}/>
                        </ControllerSection>;
                    case 'sensors':
                        return <ControllerSection status={sensorStatus} message={sensorMessage}>
                            {temperatureSensors && <TemperatureSensorSettings snapshot={temperatureSensors} connected={sensorStatus === 'ready'} onStatusChange={this.reportSensors}/>}
                        </ControllerSection>;
                    case 'waterFilling':
                        return this.renderOperational('waterFilling');
                    case 'agitator':
                        return <ControllerSection status={agitatorStatus} message={this.failureMessage(agitatorStatus, state.agitatorError)}
                            onRetry={this.loadAgitatorSettings} retrying={state.agitatorLoading || this.agitatorInFlight}>
                            <AgitatorSettingsSection agitatorDraft={state.agitatorDraft} agitatorSaving={state.agitatorSaving}
                                agitatorError={state.agitatorError} agitatorStale={state.agitatorStale}
                                pendingAgitatorSnapshot={Boolean(pendingAgitatorSnapshot)} validationError={this.agitatorValidationError()}
                                dirty={this.isAgitatorDirty()} changeDraft={this.changeAgitatorDraft} save={this.saveAgitatorSettings}
                                discard={() => agitatorSettings && this.adoptAgitatorSettings(pendingAgitatorSnapshot ?? agitatorSettings)}
                                adoptExternal={() => pendingAgitatorSnapshot && this.adoptAgitatorSettings(pendingAgitatorSnapshot)}/>
                        </ControllerSection>;
                    case 'safety':
                        return <div className="settings-stack settings-safety-groups">
                            {this.renderOperational('heaterSafety', 'Heizungs-Safety', 'Heizungs-Safety speichern')}
                            {this.renderOperational('processSafety', 'Prozess-Safety', 'Prozess-Safety speichern')}
                        </div>;
                    case 'audio':
                        return <>{this.renderOperational('audio', 'Signale')}
                            {this.operationalSectionStatus('audio') === 'ready' &&
                                <SettingsActionBar>
                                    <button className="settings-secondary" type="button" disabled={state.soundPlaying !== null}
                                        onClick={() => this.handleSoundTest(SoundType.CONFIRMATION)}>
                                        {state.soundPlaying === SoundType.CONFIRMATION ? 'Wird abgespielt…' : 'Testton abspielen'}
                                    </button>
                                </SettingsActionBar>}
                            {state.soundError && !debug && <p className="settings-error" role="alert">{state.soundError}</p>}
                            {debug && <SoundTests soundPlaying={state.soundPlaying} soundError={state.soundError}
                                disabled={this.operationalSectionStatus('audio') !== 'ready'} testSound={this.handleSoundTest}/>}
                        </>;
                    case 'fermentation':
                        return <FermentationNotificationSettings onSaved={this.reportFermentationSaved} onStatusChange={this.reportFermentation}/>;
                    case 'services':
                        return <SystemServicesSettings onSaved={this.reportServicesSaved} onStatusChange={this.reportServices}/>;
                    case 'development':
                        return <DeveloperSettings debug={debug} setDebug={setDebug}/>;
                }
            }}/>;
    }
}
