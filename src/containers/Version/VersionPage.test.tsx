import React from 'react';
import {act, render, screen, waitFor} from '@testing-library/react';
import VersionPage from './VersionPage';
import {ServiceSettingsRepository, serviceSettingsChanged} from '../../repositorys/ServiceSettingsRepository';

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
        const link = await screen.findByRole('link', {name: 'FermentationSensor – Weboberfläche öffnen'});
        expect(link).toHaveAttribute('target', '_blank');
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        expect(screen.getAllByRole('link')).toHaveLength(1);
        servicesRepository.getSettings.mockResolvedValue({...emptyServices, postgresql: {webUiUrl: 'https://pg/admin'}});
        act(() => { window.dispatchEvent(new Event(serviceSettingsChanged)); });
        await screen.findByRole('link', {name: 'PostgreSQL Administration – Weboberfläche öffnen'});
        expect(screen.queryByRole('link', {name: /FermentationSensor/})).not.toBeInTheDocument();
        expect(control).toHaveBeenCalledTimes(1);
        expect(database).toHaveBeenCalledTimes(1);
    });
    it('renders the supplied UI, control, and database versions', async (): Promise<void> => {
        render(
            <VersionPage
                version="v2.0.0"
                loadControlVersion={() => Promise.resolve('v1.2.3')}
                loadDatabaseVersion={() => Promise.resolve('v1.1.0')}
            />
        );

        expect(screen.getByRole('heading', {name: 'Version'})).toBeInTheDocument();
        expect(screen.getByTestId('application-version')).toHaveTextContent('v2.0.0');
        await waitFor(() => expect(screen.getByTestId('control-version')).toHaveTextContent('v1.2.3'));
        expect(screen.getByTestId('database-version')).toHaveTextContent('v1.1.0');
    });

    it('renders the fallback value for an empty supplied UI version', (): void => {
        render(
            <VersionPage
                version=""
                loadControlVersion={() => Promise.resolve('v1.2.3')}
                loadDatabaseVersion={() => Promise.resolve('v1.1.0')}
            />
        );

        expect(screen.getByTestId('application-version')).toHaveTextContent('unknown');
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

        await waitFor(() => expect(screen.getByTestId('control-version')).toHaveTextContent('unknown'));
        expect(screen.getByTestId('database-version')).toHaveTextContent('unknown');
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
            expect(screen.getByTestId('control-version')).toHaveTextContent('Unavailable');
        });
        expect(screen.getByTestId('database-version')).toHaveTextContent('v1.1.0');
    });

    it('shows the connected status and current socket id', (): void => {
        render(<VersionPage socketConnected socketId="abc123" loadControlVersion={() => new Promise<string>(() => {})} loadDatabaseVersion={() => new Promise<string>(() => {})} />);
        expect(screen.getByText('Verbunden')).toBeInTheDocument();
        expect(screen.getByTestId('socket-id')).toHaveTextContent('abc123');
    });

    it('shows no socket id while disconnected', (): void => {
        render(<VersionPage socketConnected={false} loadControlVersion={() => new Promise<string>(() => {})} loadDatabaseVersion={() => new Promise<string>(() => {})} />);
        expect(screen.getByText('Nicht verbunden')).toBeInTheDocument();
        expect(screen.getByTestId('socket-id')).toHaveTextContent('–');
    });
});
