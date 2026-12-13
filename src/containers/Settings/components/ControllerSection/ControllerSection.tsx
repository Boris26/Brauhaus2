import React from 'react';

export type ControllerSectionStatus = 'loading' | 'ready' | 'unavailable' | 'unsupported' | 'error' | 'stale';

export const CONTROLLER_STATUS_LABELS: Record<ControllerSectionStatus, string> = {
    loading: 'Wird geladen',
    ready: 'Bereit',
    unavailable: 'Nicht erreichbar',
    unsupported: 'Nicht unterstützt',
    error: 'Fehler',
    stale: 'Möglicherweise veraltet',
};

export const DEFAULT_CONTROLLER_STATUS_MESSAGES: Record<Exclude<ControllerSectionStatus, 'ready'>, string> = {
    loading: 'Controllerwerte werden geladen…',
    unavailable: 'Die Braumeister-Steuerung ist nicht erreichbar. Es werden keine Werte angezeigt; Bearbeiten und Speichern sind deaktiviert.',
    unsupported: 'Die verbundene Steuerung unterstützt diese Einstellung nicht (ältere Version). Bearbeiten und Speichern sind deaktiviert.',
    error: 'Die Steuerung hat die Einstellungen nicht geliefert. Bearbeiten und Speichern sind deaktiviert.',
    stale: 'Zuletzt geladene Werte – möglicherweise veraltet, keine aktuellen Controllerwerte. Bearbeiten, Speichern und Hardwareaktionen sind deaktiviert, bis die Steuerung wieder antwortet.',
};

interface Props {
    status: ControllerSectionStatus;
    message?: string;
    onRetry?: () => void;
    retrying?: boolean;
    hideContentWhenStale?: boolean;
    keepMounted?: boolean;
    children?: React.ReactNode;
}

export function ControllerSection({
    status, message, onRetry, retrying = false, hideContentWhenStale = false, keepMounted = false, children,
}: Props) {
    const showContent = status === 'ready' || (status === 'stale' && !hideContentWhenStale);
    const canRetry = onRetry && (status === 'unavailable' || status === 'error' || status === 'stale');
    return <div className={`controller-section controller-section--${status}`}>
        {status !== 'ready' && <div className="controller-section-state"
            role={status === 'error' || status === 'unavailable' ? 'alert' : 'status'}>
            <p className={status === 'error' ? 'settings-error' : 'settings-warning'}>{message ?? DEFAULT_CONTROLLER_STATUS_MESSAGES[status]}</p>
            {canRetry && <button className="settings-secondary" type="button" disabled={retrying} onClick={onRetry}>
                {retrying ? 'Wird geladen…' : 'Erneut laden'}
            </button>}
        </div>}
        {(showContent || keepMounted) && <fieldset className="controller-section-content"
            hidden={!showContent} disabled={status !== 'ready'}>{children}</fieldset>}
    </div>;
}
