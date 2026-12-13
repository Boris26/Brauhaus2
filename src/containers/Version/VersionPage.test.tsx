import React from 'react';
import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import VersionPage from './VersionPage';
import {FermentationRepository} from '../../repositorys/FermentationRepository';
import {ServiceSettingsRepository, serviceSettingsChanged} from '../../repositorys/ServiceSettingsRepository';

jest.mock('../../repositorys/FermentationRepository', () => ({
    FermentationRepository: {getDevices: jest.fn()},
}));

jest.mock('../../utils/version/componentVersions', () => ({ComponentVersionService: {
    getControlVersion: jest.fn(), getDatabaseVersion: jest.fn(),
}}));
jest.mock('../../utils/version/appVersion', () => ({getApplicationVersion: () => 'unknown'}));

jest.mock('../../repositorys/ServiceSettingsRepository', () => ({
    ServiceSettingsRepository: {getSettings: jest.fn()}, serviceSettingsChanged: 'service-settings-changed',
}));
const servicesRepository = ServiceSettingsRepository as jest.Mocked<typeof ServiceSettingsRepository>;
const emptyServices = {fermentationSensor: {webUiUrl: null}, victoriaLogs: {webUiUrl: null}, postgresql: {webUiUrl: null}};
beforeEach(() => { servicesRepository.getSettings.mockResolvedValue(emptyServices); });


describe('VersionPage', () => {
    it('shows only valid configured links and refreshes after saving without repeating diagnostics', async () => {
        // Deliberate security-validation fixture.
        // eslint-disable-next-line no-script-url
        servicesRepository.getSettings.mockResolvedValue({...emptyServices, fermentationSensor: {webUiUrl: 'http://sensor/ui'}, victoriaLogs: {webUiUrl: 'javascript:alert(1)'}});
        const control = jest.fn(async () => 'v1');
        const database = jest.fn(async () => 'v2');
        render(<VersionPage loadControlVersion={control} loadDatabaseVersion={database}/>);
        const link = await screen.findByRole('link', {name: 'Öffnen'});
        expect(link).toHaveAttribute('target', '_blank');
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        expect(link.querySelector('svg')).toBeInTheDocument();
        expect(screen.queryByText('Weboberfläche öffnen')).not.toBeInTheDocument();
        expect(screen.getAllByRole('link')).toHaveLength(1);
        servicesRepository.getSettings.mockResolvedValue({...emptyServices, postgresql: {webUiUrl: 'https://pg/admin'}});
        act(() => { window.dispatchEvent(new Event(serviceSettingsChanged)); });
        await screen.findByRole('link', {name: 'Öffnen'});
        expect(screen.getAllByRole('link')).toHaveLength(1);
        expect(control).toHaveBeenCalledTimes(1);
        expect(database).toHaveBeenCalledTimes(1);
    });

    beforeEach(() => {
        jest.mocked(FermentationRepository.getDevices).mockReset().mockImplementation(() => new Promise(() => {}));
    });

    it('renders the supplied UI, control, and database versions', async (): Promise<void> => {
        render(
            <VersionPage
                version="v2.0.0"
                loadControlVersion={() => Promise.resolve('v1.2.3')}
                loadDatabaseVersion={() => Promise.resolve('v1.1.0')}
            />
        );

        expect(screen.getByRole('heading', {name: 'Systeminformationen'})).toBeInTheDocument();
        expect(screen.getByTestId('application-version')).toHaveTextContent('v2.0.0');
        await waitFor(() => expect(screen.getByTestId('control-version')).toHaveTextContent('v1.2.3'));
        expect(screen.getByTestId('database-version')).toHaveTextContent('v1.1.0');
    });

    it('renders the fallback value for an empty supplied UI version', (): void => {
        render(
            <VersionPage
                version=""
                loadControlVersion={() => new Promise<string>(() => {})}
                loadDatabaseVersion={() => new Promise<string>(() => {})}
            />
        );

        expect(screen.getByTestId('application-version')).toHaveTextContent('–');
    });

    it('displays loading states while diagnostics are pending', (): void => {
        render(
            <VersionPage
                version="v2.0.0"
                loadControlVersion={() => new Promise<string>(() => {})}
                loadDatabaseVersion={() => new Promise<string>(() => {})}
            />
        );

        expect(screen.getByTestId('control-version')).toHaveTextContent('Loading…');
        expect(screen.getByTestId('database-version')).toHaveTextContent('Loading…');
    });

    it('displays backend unknown values without treating them as failures', async (): Promise<void> => {
        render(
            <VersionPage
                version="v2.0.0"
                loadControlVersion={() => Promise.resolve('unknown')}
                loadDatabaseVersion={() => Promise.resolve('unknown')}
            />
        );

        await waitFor(() => expect(screen.getByTestId('control-version')).toHaveTextContent('–'));
        expect(screen.getByTestId('database-version')).toHaveTextContent('–');
    });

    it('keeps successful results visible when one request fails', async (): Promise<void> => {
        render(
            <VersionPage
                version="v2.0.0"
                loadControlVersion={() => Promise.reject(new Error('offline'))}
                loadDatabaseVersion={() => Promise.resolve('v1.1.0')}
            />
        );

        await waitFor((): void => {
            expect(screen.getByTestId('control-version')).toHaveTextContent('–');
        });
        expect(screen.getByTestId('database-version')).toHaveTextContent('v1.1.0');
    });

    it('shows the connected status and reveals the full socket id on demand', (): void => {
        render(<VersionPage socketConnected socketId="abc123" loadControlVersion={() => new Promise<string>(() => {})} loadDatabaseVersion={() => new Promise<string>(() => {})} />);
        expect(screen.getByText('Verbunden')).toBeInTheDocument();
        const details = screen.getByText('Verbindungsdetails').closest('details') as HTMLDetailsElement;
        expect(details).not.toHaveAttribute('open');
        fireEvent.click(screen.getByText('Verbindungsdetails'));
        expect(details).toHaveAttribute('open');
        expect(screen.getByTestId('socket-id')).toHaveTextContent('abc123');
    });

    it('shows no socket id while disconnected', (): void => {
        render(<VersionPage socketConnected={false} loadControlVersion={() => new Promise<string>(() => {})} loadDatabaseVersion={() => new Promise<string>(() => {})} />);
        expect(screen.getByText('Nicht verbunden')).toBeInTheDocument();
        expect(screen.getByTestId('socket-id')).toHaveTextContent('–');
    });

    it('loads and displays each sensor firmware independently', async (): Promise<void> => {
        jest.mocked(FermentationRepository.getDevices).mockResolvedValue([
            {deviceUid: 'one', deviceName: 'FERM-1', displayName: 'Keller', firmwareVersion: '1.2.3'},
            {deviceUid: 'two', deviceName: 'FERM-2', firmwareVersion: '2.0.0'},
            {deviceUid: 'three', firmwareVersion: null},
            {deviceUid: 'four'},
        ]);
        render(<VersionPage loadControlVersion={() => Promise.resolve('v1')} loadDatabaseVersion={() => Promise.resolve('v2')} />);

        await screen.findByText('Fermentation Sensor · Keller');
        expect(FermentationRepository.getDevices).toHaveBeenCalledTimes(1);
        const valueFor = (name: string) => within(screen.getByText(name).closest('.version-info-row') as HTMLElement).getByTestId('sensor-version');
        expect(valueFor('Fermentation Sensor · Keller')).toHaveTextContent('1.2.3');
        expect(valueFor('Fermentation Sensor · FERM-2')).toHaveTextContent('2.0.0');
        expect(valueFor('Fermentation Sensor · Sensor 3')).toHaveTextContent('–');
        expect(valueFor('Fermentation Sensor · Sensor 4')).toHaveTextContent('–');
        expect(screen.getByTestId('database-version')).toHaveTextContent('v2');
        expect(screen.getByText('Geräte-ID: one')).toBeInTheDocument();
        expect(screen.getByText('Geräte-ID: two')).toBeInTheDocument();
    });

    it('distinguishes loading, empty and failed sensor lists', async (): Promise<void> => {
        const never = () => new Promise<string>(() => {});
        const {unmount} = render(<VersionPage loadControlVersion={never} loadDatabaseVersion={never} loadFermentationDevices={() => new Promise(() => {})} />);
        expect(screen.getByTestId('sensor-version-status')).toHaveTextContent('Loading…');
        unmount();

        const empty = render(<VersionPage loadControlVersion={never} loadDatabaseVersion={never} loadFermentationDevices={() => Promise.resolve([])} />);
        expect(await screen.findByText('Kein Sensor verfügbar')).toBeInTheDocument();
        empty.unmount();

        render(<VersionPage loadControlVersion={never} loadDatabaseVersion={never} loadFermentationDevices={() => Promise.reject(new Error('offline'))} />);
        await waitFor(() => expect(screen.getByTestId('sensor-version-status')).toHaveTextContent('–'));
    });
});
