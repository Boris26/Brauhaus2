import {act, fireEvent, render, screen} from '@testing-library/react';
import {LazyView} from './ViewBoundary';

const Page = () => <h1>Ansicht bereit</h1>;

it('shows loading, catches a rejected import and retries only the view', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
        const chunkError = new Error('ChunkLoadError');
        const load = jest.fn()
            .mockRejectedValueOnce(chunkError)
            .mockResolvedValueOnce({default: Page});
        render(<>
            <div role="dialog">Globale Sicherheit</div>
            <LazyView view="INGREDIENTS" load={load} viewProps={{}} />
        </>);

        expect(screen.getByRole('status')).toBeVisible();
        expect(await screen.findByRole('alert')).toHaveTextContent('Ansicht konnte nicht geladen werden.');
        expect(screen.getByRole('dialog')).toBeVisible();
        expect(log).toHaveBeenCalledWith('Ansichtsfehler', expect.objectContaining({
            view: 'INGREDIENTS', phase: 'import', error: chunkError, version: expect.any(String),
        }));

        fireEvent.click(screen.getByRole('button', {name: 'Erneut versuchen'}));
        expect(await screen.findByRole('heading', {name: 'Ansicht bereit'})).toBeVisible();
        expect(load).toHaveBeenCalledTimes(2);
        expect(screen.getByRole('dialog')).toBeVisible();
    } finally {
        log.mockRestore();
    }
});

it('shows a retry for an import that never settles', async () => {
    jest.useFakeTimers();
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
        render(<LazyView view="VERSION" load={() => new Promise<never>(() => {})} viewProps={{}} />);
        expect(screen.getByRole('status')).toBeVisible();
        await act(async () => { jest.advanceTimersByTime(45_000); });
        expect(screen.getByRole('alert')).toHaveTextContent('Ansicht konnte nicht geladen werden.');
    } finally {
        log.mockRestore();
        jest.useRealTimers();
    }
});

it('catches a view render error while keeping surrounding navigation usable', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('Render failed');
    let ready = false;
    const BrokenPage = () => {
        if (!ready) throw failure;
        return <Page />;
    };
    try {
        const navigate = jest.fn();
        const load = async () => ({default: BrokenPage});
        render(<>
            <button type="button" onClick={navigate}>Navigation</button>
            <LazyView view="PRODUCTION" load={load} viewProps={{}} />
        </>);

        expect(await screen.findByRole('alert')).toHaveTextContent('Ansicht konnte nicht dargestellt werden.');
        fireEvent.click(screen.getByRole('button', {name: 'Navigation'}));
        expect(navigate).toHaveBeenCalledTimes(1);
        expect(log).toHaveBeenCalledWith('Ansichtsfehler', expect.objectContaining({
            view: 'PRODUCTION', phase: 'render', error: failure,
        }));
        ready = true;
        fireEvent.click(screen.getByRole('button', {name: 'Erneut versuchen'}));
        expect(await screen.findByRole('heading', {name: 'Ansicht bereit'})).toBeVisible();
    } finally {
        log.mockRestore();
    }
});
