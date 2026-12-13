import axios from 'axios';

export type PushSubscriptionState = 'checking' | 'unknown' | 'subscribed' | 'unsubscribed';

export interface PushFeedback {
    message: string;
    details?: string;
}

export function formatPushError(error: unknown): PushFeedback {
    const fallback = 'Die Push-Aktion konnte nicht abgeschlossen werden.';
    const cause = error instanceof Error ? error.cause : undefined;
    const transport = axios.isAxiosError(error) ? error : axios.isAxiosError(cause) ? cause : undefined;
    if (transport) {
        const status = transport.response?.status;
        const diagnostic = [status && `HTTP ${status}`, transport.code, transport.message].filter(Boolean).join(' · ');
        if (!axios.isAxiosError(error) && error instanceof Error) {
            return {message: error.message, details: diagnostic};
        }
        if (typeof status === 'number') {
            const message = status === 502 || status === 503 || status === 504
                ? 'Der Push-Dienst ist momentan nicht verfügbar'
                : 'Der Push-Dienst konnte die Anfrage nicht verarbeiten';
            return {message: `${message} (HTTP ${status}).`, details: diagnostic};
        }
        return {
            message: transport.code === 'ERR_NETWORK' ? 'Der Push-Dienst konnte nicht erreicht werden.' : fallback,
            details: diagnostic || undefined,
        };
    }
    if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
        return {message: 'Der Browser konnte die Push-Aktion nicht abschließen.', details: `${error.name} · ${error.message}`};
    }
    return {message: error instanceof Error && error.message ? error.message : fallback,
        details: cause instanceof Error ? cause.message : undefined};
}
