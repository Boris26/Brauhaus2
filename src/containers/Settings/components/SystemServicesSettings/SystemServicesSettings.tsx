import React from 'react';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import {SettingsAccordion} from '../SettingsAccordion/SettingsAccordion';
import {ServiceKey, ServiceSettings, systemServices, validServiceUrl} from '../../../../model/ServiceSettings';
import {ServiceSettingsRepository} from '../../../../repositorys/ServiceSettingsRepository';

export function SystemServicesSettings({onSaved}: {onSaved?: () => void}) {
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
    const save = async () => {
        if (!draft || saving || invalid) return;
        setSaving(true); setError(undefined);
        try {
            const confirmed = await ServiceSettingsRepository.update(draft);
            if (mounted.current) { setSettings(confirmed); setDraft(confirmed); onSaved?.(); }
        } catch { if (mounted.current) setError('Systemdienste konnten nicht gespeichert werden. Die Eingaben bleiben erhalten.'); }
        finally { if (mounted.current) setSaving(false); }
    };
    return <SettingsAccordion icon={<SettingsOutlinedIcon/>} title="Systemdienste" description="Weboberflächen der Systemkomponenten. Leere Felder entfernen den Link.">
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
            <div className="settings-actions"><button className="settings-primary" disabled={saving || Boolean(invalid) || JSON.stringify(settings) === JSON.stringify(draft)} onClick={save}>{saving ? 'Wird gespeichert…' : 'Speichern'}</button></div>
        </div>}
    </SettingsAccordion>;
}
