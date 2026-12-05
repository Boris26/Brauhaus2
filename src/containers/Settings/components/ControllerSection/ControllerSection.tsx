import React from 'react';
import {SettingsAccordion} from '../SettingsAccordion/SettingsAccordion';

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

interface ControllerSectionProps {
    icon: React.ReactNode;
    title: string;
    description: string;
    status: ControllerSectionStatus;
    className?: string;
    message?: string;
    onRetry?: () => void;
    retrying?: boolean;
    /** Hide the content (for example hardware actions) while only stale values are available. */
    hideContentWhenStale?: boolean;
    children?: React.ReactNode;
}

/**
 * Settings accordion for controller-owned values. It is always rendered; the status decides
 * whether the content is shown and disables every native control unless the values are current.
 */
export const ControllerSection = ({
    icon, title, description, status, className, message, onRetry, retrying = false, hideContentWhenStale = false, children,
}: ControllerSectionProps) => {
    const showContent = status === 'ready' || (status === 'stale' && !hideContentWhenStale);
    const canRetry = onRetry && (status === 'unavailable' || status === 'error' || status === 'stale');
    return <SettingsAccordion
        className={`controller-section controller-section--${status} ${className ?? ''}`.trim()}
        icon={icon}
        title={title}
        description={description}
        status={status === 'ready' ? undefined : <span className={`controller-status controller-status--${status}`}>{CONTROLLER_STATUS_LABELS[status]}</span>}
    >
        {status !== 'ready' && <div className="controller-section-state" role={status === 'error' || status === 'unavailable' ? 'alert' : 'status'} aria-live="polite">
            <p className={status === 'error' ? 'settings-error' : 'settings-warning'}>{message ?? DEFAULT_CONTROLLER_STATUS_MESSAGES[status]}</p>
            {canRetry && <button className="settings-secondary" type="button" disabled={retrying} onClick={onRetry}>
                {retrying ? 'Wird geladen…' : 'Erneut laden'}
            </button>}
        </div>}
        {showContent && <fieldset className="controller-section-content" disabled={status !== 'ready'}>{children}</fieldset>}
    </SettingsAccordion>;
};
