import React from 'react';
import {SettingsActionBar} from '../SettingsSection';
import {ServiceKey, ServiceSettings, systemServices, validServiceUrl} from '../../../../model/ServiceSettings';
import {ServiceSettingsRepository} from '../../../../repositorys/ServiceSettingsRepository';

export function SystemServicesSettings({onSaved, onStatusChange}: {
    onSaved?: () => void;
    onStatusChange?: (status: {dirty: boolean; busy: boolean; error: boolean; loading: boolean}) => void;
}) {
    const [settings, setSettings] = React.useState<ServiceSettings>();
    const [draft, setDraft] = React.useState<ServiceSettings>();
    const [error, setError] = React.useState<string>();
    const [loading, setLoading] = React.useState(true);
    const [saving, setSaving] = React.useState(false);
    const mounted = React.useRef(false);
    const load = React.useCallback(async () => {
        setLoading(true);
        setError(undefined);
        try {
            const confirmed = await ServiceSettingsRepository.getSettings();
            if (mounted.current) { setSettings(confirmed); setDraft(confirmed); }
        } catch { if (mounted.current) setError('Systemdienste konnten nicht geladen werden.'); }
        finally { if (mounted.current) setLoading(false); }
    }, []);
    React.useEffect(() => { mounted.current = true; void load(); return () => { mounted.current = false; }; }, [load]);
    const keys = Object.keys(systemServices) as ServiceKey[];
    const invalid = draft && keys.some(key => draft[key].webUiUrl && !validServiceUrl(draft[key].webUiUrl));
    const dirty = Boolean(draft && JSON.stringify(settings) !== JSON.stringify(draft));
    React.useEffect(() => {
        onStatusChange?.({dirty, busy: saving, error: Boolean(error), loading});
    }, [dirty, saving, error, loading, onStatusChange]);
    const save = async () => {
        if (!draft || saving || invalid) return;
        setSaving(true); setError(undefined);
        try {
            const confirmed = await ServiceSettingsRepository.update(draft);
            if (mounted.current) { setSettings(confirmed); setDraft(confirmed); onSaved?.(); }
        } catch { if (mounted.current) setError('Systemdienste konnten nicht gespeichert werden. Die Eingaben bleiben erhalten.'); }
        finally { if (mounted.current) setSaving(false); }
    };
    return <>
        {loading && <p role="status">Systemdienste werden geladen…</p>}
        {error && <p className="settings-error" role="alert">{error}</p>}
        {!loading && !draft && <button className="settings-secondary" onClick={load}>Erneut versuchen</button>}
        {draft && <div className="operational-fields">
            {keys.map(key => <label className="system-service-field" key={key}>
                {systemServices[key]} – Weboberfläche
                <input type="url" value={draft[key].webUiUrl ?? ''} disabled={saving}
                    aria-invalid={Boolean(draft[key].webUiUrl && !validServiceUrl(draft[key].webUiUrl))}
                    onChange={event => setDraft({...draft, [key]: {webUiUrl: event.target.value.trim() || null}})}/>
            </label>)}
            {invalid && <p className="settings-error" role="alert">Bitte absolute HTTP- oder HTTPS-URLs ohne Zugangsdaten eingeben.</p>}
            <SettingsActionBar dirty={dirty}>
                <button className="settings-secondary" disabled={saving || !dirty} onClick={() => setDraft(settings)}>Änderungen verwerfen</button>
                <button className="settings-primary" disabled={saving || Boolean(invalid) || !dirty} onClick={save}>{saving ? 'Wird gespeichert…' : 'Speichern'}</button>
            </SettingsActionBar>
        </div>}
    </>;
}
