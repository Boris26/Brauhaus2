import React from 'react';
import {render, screen, waitFor, within} from '@testing-library/react';
import VersionPage from './VersionPage';
import {getApplicationVersion} from '../../utils/version/appVersion';
import {FermentationRepository} from '../../repositorys/FermentationRepository';

jest.mock('../../repositorys/FermentationRepository', () => ({
    FermentationRepository: {getDevices: jest.fn()},
}));

describe('VersionPage', () => {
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

        expect(screen.getByRole('heading', {name: 'Version'})).toBeInTheDocument();
        expect(screen.getByTestId('application-version')).toHaveTextContent('v2.0.0');
        await waitFor(() => {
            expect(screen.getByTestId('control-version')).toHaveTextContent('v1.2.3');
            expect(screen.getByTestId('database-version')).toHaveTextContent('v1.1.0');
        });
    });

    it('renders the fallback value for an empty supplied UI version', (): void => {
        render(
            <VersionPage
                version=""
                loadControlVersion={() => new Promise<string>(() => {})}
                loadDatabaseVersion={() => new Promise<string>(() => {})}
            />
        );

        expect(screen.getByTestId('application-version')).toHaveTextContent(getApplicationVersion());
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

        await waitFor(() => {
            expect(screen.getByTestId('control-version')).toHaveTextContent('unknown');
            expect(screen.getByTestId('database-version')).toHaveTextContent('unknown');
        });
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
            expect(screen.getByTestId('database-version')).toHaveTextContent('v1.1.0');
        });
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
        const valueFor = (name: string) => within(screen.getByText(name).parentElement as HTMLElement).getByTestId('sensor-version');
        expect(valueFor('Fermentation Sensor · Keller')).toHaveTextContent('1.2.3');
        expect(valueFor('Fermentation Sensor · FERM-2')).toHaveTextContent('2.0.0');
        expect(valueFor('Fermentation Sensor · Sensor 3')).toHaveTextContent('Unbekannt');
        expect(valueFor('Fermentation Sensor · Sensor 4')).toHaveTextContent('Unbekannt');
        expect(screen.getByTestId('database-version')).toHaveTextContent('v2');
        expect(screen.queryByText('one')).not.toBeInTheDocument();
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
        expect(await screen.findByText('Unavailable')).toBeInTheDocument();
    });
});
