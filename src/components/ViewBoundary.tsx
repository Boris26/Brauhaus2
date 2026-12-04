import React, {Suspense, useMemo, useState} from 'react';
import {getApplicationVersion} from '../utils/version/appVersion';

type ViewLoader<P> = () => Promise<{default: React.ComponentType<P>}>;

class ViewLoadError extends Error {
    constructor(readonly reason: unknown, readonly attempt: number) {
        super('View import failed');
    }
}

interface ViewBoundaryProps {
    view: string;
    onRetry: () => void;
    children: React.ReactNode;
}

class ViewBoundary extends React.Component<ViewBoundaryProps, {failed: boolean; loadFailed: boolean}> {
    state = {failed: false, loadFailed: false};

    static getDerivedStateFromError(error: unknown) {
        return {failed: true, loadFailed: error instanceof ViewLoadError};
    }

    componentDidCatch(error: unknown, info: React.ErrorInfo) {
        const loadFailed = error instanceof ViewLoadError;
        console.error('Ansichtsfehler', {
            phase: loadFailed ? 'import' : 'render',
            attempt: loadFailed ? error.attempt : undefined,
            view: this.props.view,
            version: getApplicationVersion(),
            path: window.location.pathname,
            error: loadFailed ? error.reason : error,
            componentStack: info.componentStack,
        });
    }

    render() {
        if (!this.state.failed) return this.props.children;
        return (
            <section className="view-feedback">
                <p role="alert">
                    {this.state.loadFailed ? 'Ansicht konnte nicht geladen werden.' : 'Ansicht konnte nicht dargestellt werden.'}
                </p>
                <button type="button" className="brauhaus-button brauhaus-button-secondary" onClick={this.props.onRetry}>
                    Erneut versuchen
                </button>
            </section>
        );
    }
}

export function LazyView<P extends object>({view, load, viewProps}: {
    view: string;
    load: ViewLoader<P>;
    viewProps: P;
}) {
    const [attempt, setAttempt] = useState(0);
    // React.lazy caches a rejected import. A new component type lets a retry start a new import.
    const Page = useMemo(() => React.lazy(async () => {
        let timeout: ReturnType<typeof setTimeout> | undefined;
        try {
            return await Promise.race([
                load(),
                new Promise<never>((_, reject) => {
                    timeout = setTimeout(() => reject(new Error('View import timed out after 45 seconds')), 45_000);
                }),
            ]);
        } catch (error) {
            throw new ViewLoadError(error, attempt + 1);
        } finally {
            clearTimeout(timeout);
        }
    }), [load, attempt]) as unknown as React.ComponentType<P>;

    return (
        <ViewBoundary key={attempt} view={view} onRetry={() => setAttempt(value => value + 1)}>
            <Suspense fallback={<div className="view-feedback" role="status">Lade Ansicht…</div>}>
                <Page {...viewProps} />
            </Suspense>
        </ViewBoundary>
    );
}
