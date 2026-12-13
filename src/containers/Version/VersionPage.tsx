import React from 'react';
import './VersionPage.css';
import {getApplicationVersion} from '../../utils/version/appVersion';
import {ComponentVersionService} from '../../utils/version/componentVersions';
import {ServiceKey, ServiceSettings, systemServices, validServiceUrl} from '../../model/ServiceSettings';
import {ServiceSettingsRepository, serviceSettingsChanged} from '../../repositorys/ServiceSettingsRepository';
import {FermentationRepository} from '../../repositorys/FermentationRepository';
import {FermentationDevice} from '../../model/Fermentation';

const unavailableVersion = 'Unavailable';
const loadingVersion = 'Loading…';

interface VersionPageProps {
    version?: string;
    loadControlVersion?: () => Promise<string>;
    loadDatabaseVersion?: () => Promise<string>;
    loadFermentationDevices?: () => Promise<FermentationDevice[]>;
    socketConnected?: boolean;
    socketId?: string;
}

interface VersionPageState {
    services?: ServiceSettings;
    servicesError?: string;
    controlVersion: string;
    databaseVersion: string;
    isControlLoading: boolean;
    isDatabaseLoading: boolean;
    fermentationDevices: FermentationDevice[];
    isFermentationLoading: boolean;
    fermentationError: boolean;
}

class VersionPage extends React.Component<VersionPageProps, VersionPageState> {
    constructor(aProps: VersionPageProps) {
        super(aProps);
        this.state = {
            controlVersion: loadingVersion,
            databaseVersion: loadingVersion,
            isControlLoading: true,
            isDatabaseLoading: true,
            fermentationDevices: [],
            isFermentationLoading: true,
            fermentationError: false,
        };
    }

    componentDidMount(): void {
        this.mounted = true;
        void this.loadServices();
        window.addEventListener(serviceSettingsChanged, this.loadServices);
        window.addEventListener('focus', this.loadServices);
        this.loadControlVersion();
        this.loadDatabaseVersion();
        this.loadFermentationDevices();
    }

    private mounted = false;
    private servicesRequest = 0;

    componentWillUnmount(): void {
        this.mounted = false;
        window.removeEventListener(serviceSettingsChanged, this.loadServices);
        window.removeEventListener('focus', this.loadServices);
    }

    private loadServices = async (): Promise<void> => {
        const request = ++this.servicesRequest;
        try {
            const services = await ServiceSettingsRepository.getSettings();
            if (this.mounted && request === this.servicesRequest) this.setState({services, servicesError: undefined});
        } catch {
            if (this.mounted && request === this.servicesRequest) this.setState({services: undefined, servicesError: 'Systemdienste konnten nicht geladen werden.'});
        }
    };

    getVersion = (): string => {
        const {version} = this.props;
        if (version === undefined || version.trim().length === 0) {
            return getApplicationVersion();
        }

        return version;
    }

    private loadControlVersion = (): void => {
        const loader = this.props.loadControlVersion || ComponentVersionService.getControlVersion;
        loader()
            .then((aVersion: string): void => {
                this.setState({controlVersion: aVersion, isControlLoading: false});
            })
            .catch((): void => {
                this.setState({controlVersion: unavailableVersion, isControlLoading: false});
            });
    }

    private loadDatabaseVersion = (): void => {
        const loader = this.props.loadDatabaseVersion || ComponentVersionService.getDatabaseVersion;
        loader()
            .then((aVersion: string): void => {
                this.setState({databaseVersion: aVersion, isDatabaseLoading: false});
            })
            .catch((): void => {
                this.setState({databaseVersion: unavailableVersion, isDatabaseLoading: false});
            });
    }

    private loadFermentationDevices = (): void => {
        const loader = this.props.loadFermentationDevices || (() => FermentationRepository.getDevices());
        loader()
            .then((devices: FermentationDevice[]): void => {
                this.setState({fermentationDevices: devices, isFermentationLoading: false});
            })
            .catch((): void => {
                this.setState({fermentationError: true, isFermentationLoading: false});
            });
    }

    private renderVersionRow(aLabel: string, aValue: string, aTestId: string, aIsLoading: boolean, service?: ServiceKey): React.ReactNode {
        return (
            <div className="version-value-row">
                <span className="version-label">{aLabel}</span>
                <span
                    className={`version-value ${aIsLoading ? 'version-value-loading' : ''}`}
                    data-testid={aTestId}
                >
                    {aValue}
                </span>
                {service && this.renderServiceLink(service)}
            </div>
        );
    }

    private renderServiceLink(service: ServiceKey): React.ReactNode {
        const url = this.state.services?.[service]?.webUiUrl;
        return validServiceUrl(url) ? <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`${systemServices[service]} – Weboberfläche öffnen`}>Weboberfläche öffnen</a> : null;
    }

    render(): React.ReactNode {
        const {controlVersion, databaseVersion, isControlLoading, isDatabaseLoading, fermentationDevices, isFermentationLoading, fermentationError} = this.state;
        const {socketConnected = false, socketId} = this.props;
        return (
            <div className="version-page">
                <section className="version-card">
                    <p className="version-eyebrow">Anwendungsinformationen</p>
                    <h2>Version</h2>
                    <p className="version-description">
                        Versionsinformationen für die Benutzeroberfläche, die Steuerung, die Datenbankanwendung und die Gärsensoren.
                    </p>
                    {this.renderVersionRow('Brauhaus', this.getVersion(), 'application-version', false)}
                    {this.renderVersionRow('Braumeister', controlVersion, 'control-version', isControlLoading)}
                    {this.renderVersionRow('Beer Data Store', databaseVersion, 'database-version', isDatabaseLoading)}
                    {isFermentationLoading
                        ? this.renderVersionRow('Fermentation Sensor', loadingVersion, 'sensor-version-status', true, 'fermentationSensor')
                        : fermentationError
                            ? this.renderVersionRow('Fermentation Sensor', unavailableVersion, 'sensor-version-status', false, 'fermentationSensor')
                            : fermentationDevices.length === 0
                                ? this.renderVersionRow('Fermentation Sensor', 'Kein Sensor verfügbar', 'sensor-version-status', false, 'fermentationSensor')
                                : fermentationDevices.map((device, index) => (
                                    <React.Fragment key={device.deviceUid}>
                                        {this.renderVersionRow(`Fermentation Sensor · ${device.displayName || device.deviceName || `Sensor ${index + 1}`}`, device.firmwareVersion ?? 'Unbekannt', 'sensor-version', false, 'fermentationSensor')}
                                    </React.Fragment>
                                ))}
                    {(['victoriaLogs', 'postgresql'] as ServiceKey[]).map(service => validServiceUrl(this.state.services?.[service]?.webUiUrl) ? <div className="version-value-row" key={service}>
                        <span className="version-label">{systemServices[service]}</span>{this.renderServiceLink(service)}
                    </div> : null)}
                    {this.state.servicesError && <p role="status">{this.state.servicesError}</p>}
                </section>
                <section className="version-card socket-card" aria-labelledby="socket-connection-title">
                    <h2 id="socket-connection-title">Socket-Verbindung</h2>
                    <div className="version-value-row">
                        <span className="version-label">Status</span>
                        <span className={`socket-status ${socketConnected ? 'socket-status-connected' : 'socket-status-disconnected'}`}>
                            <span className="socket-status-indicator" aria-hidden="true" />
                            {socketConnected ? 'Verbunden' : 'Nicht verbunden'}
                        </span>
                    </div>
                    <div className="version-value-row">
                        <span className="version-label">Socket-ID</span>
                        <span className="version-value socket-id" data-testid="socket-id">
                            {socketConnected && socketId ? socketId : '–'}
                        </span>
                    </div>
                </section>
            </div>
        );
    }
}

export default VersionPage;
