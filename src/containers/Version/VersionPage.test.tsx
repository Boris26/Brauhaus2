import React from 'react';
import {render, screen, waitFor} from '@testing-library/react';
import VersionPage from './VersionPage';
import {getApplicationVersion} from '../../utils/version/appVersion';

describe('VersionPage', () => {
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
                loadControlVersion={() => Promise.resolve('v1.2.3')}
                loadDatabaseVersion={() => Promise.resolve('v1.1.0')}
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
});
