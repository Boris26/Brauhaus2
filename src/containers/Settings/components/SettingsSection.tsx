import React, {useId} from 'react';
import {ControllerSectionStatus, CONTROLLER_STATUS_LABELS} from './ControllerSection/ControllerSection';

export type SettingsStatus = ControllerSectionStatus | 'dirty' | 'active';

export const settingsStatusLabels: Record<SettingsStatus, string> = {
    ...CONTROLLER_STATUS_LABELS,
    dirty: 'Ungespeicherte Änderungen',
    active: 'Kalibrierung läuft',
};

const symbols: Record<SettingsStatus, string> = {
    ready: '✓', loading: '…', unavailable: '⊘', unsupported: '?',
    error: '!', stale: '⚠︎', dirty: '●', active: '▶︎',
};

export function SettingsStatusIndicator({status, compact = false}: {status: SettingsStatus; compact?: boolean}) {
    return <span className={`settings-status settings-status--${status}${compact ? ' settings-status--compact' : ''}`}>
        <span aria-hidden="true">{symbols[status]}</span>
        {!compact && settingsStatusLabels[status]}
    </span>;
}

export function SettingsSection({title, description, statuses, children, separateCards = false}: {
    title: string; description: string; statuses: SettingsStatus[]; children: React.ReactNode; separateCards?: boolean;
}) {
    const headingId = useId();
    return <section className="settings-section" aria-labelledby={headingId}>
        <header className="settings-section-header">
            <div>
                <h1 id={headingId} tabIndex={-1}>{title}</h1>
                <p>{description}</p>
            </div>
            <div className="settings-section-statuses">
                {(statuses.length ? statuses : ['ready' as const]).map(status =>
                    <SettingsStatusIndicator key={status} status={status}/>)}
            </div>
        </header>
        <div className={`settings-section-body${separateCards ? ' settings-section-body--cards' : ' settings-card-surface'}`}>{children}</div>
    </section>;
}

export function SettingsCard({title, className = '', children}: {
    title: string; className?: string; children: React.ReactNode;
}) {
    const headingId = useId();
    return <section className={`settings-card-surface settings-card ${className}`.trim()} aria-labelledby={headingId}>
        <h2 id={headingId}>{title}</h2>
        {children}
    </section>;
}

export function SettingsFieldGroup({title, children}: {title?: string; children: React.ReactNode}) {
    return <section className="settings-field-group">
        {title && <h2>{title}</h2>}
        {children}
    </section>;
}

export function SettingsActionBar({dirty, error, children}: {
    dirty?: boolean; error?: string | null; children: React.ReactNode;
}) {
    return <div className="settings-action-bar">
        {error && <p className="settings-error" role="alert">{error}</p>}
        {dirty && <span className="settings-action-dirty">Ungespeicherte Änderungen</span>}
        <div className="settings-actions">{children}</div>
    </div>;
}
