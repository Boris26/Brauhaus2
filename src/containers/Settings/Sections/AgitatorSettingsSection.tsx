import React from 'react';
import {SettingsNumberField} from '../components/SettingsNumberField/SettingsNumberField';
import {SettingsActionBar} from '../components/SettingsSection';

export type AgitatorDraft = {speed: string; intervalOnMinutes: string; intervalOffMinutes: string};

export function AgitatorSettingsSection({agitatorDraft, agitatorSaving, agitatorError, agitatorStale, pendingAgitatorSnapshot,
    validationError, dirty, changeDraft, adoptExternal, save, discard}: {
    agitatorDraft?: AgitatorDraft; agitatorSaving: boolean; agitatorError: string | null; agitatorStale: boolean;
    pendingAgitatorSnapshot: boolean; validationError: string | null; dirty: boolean;
    changeDraft: (field: keyof AgitatorDraft, value: string) => void;
    adoptExternal: () => void; save: () => void; discard: () => void;
}) {
    if (!agitatorDraft) return null;
    return (
        <div className="agitator-defaults-controls">
            <div className="agitator-default-fields">
                <SettingsNumberField value={agitatorDraft.speed} label="Geschwindigkeit" unit="%" step={1} min={0} max={100} disabled={agitatorSaving} invalid={validationError?.startsWith('Geschwindigkeit')} onChange={(value) => changeDraft('speed', value)}/>
                <SettingsNumberField value={agitatorDraft.intervalOnMinutes} label="Laufzeit" unit="min" step={1} min={0} disabled={agitatorSaving} invalid={validationError?.startsWith('Laufzeit')} onChange={(value) => changeDraft('intervalOnMinutes', value)}/>
                <SettingsNumberField value={agitatorDraft.intervalOffMinutes} label="Pausenzeit" unit="min" step={1} min={0} disabled={agitatorSaving} invalid={validationError?.startsWith('Pausenzeit')} onChange={(value) => changeDraft('intervalOffMinutes', value)}/>
            </div>
            {validationError && <p className="settings-error" role="alert">{validationError}</p>}
            {pendingAgitatorSnapshot && <div className="settings-warning" role="status">Die Controllerwerte wurden extern geändert. Deine ungespeicherten Eingaben bleiben erhalten.
                <button className="settings-secondary" type="button" onClick={adoptExternal}>Externe Werte übernehmen</button>
            </div>}
            <SettingsActionBar dirty={dirty} error={!agitatorStale ? agitatorError : null}>
                <button className="settings-secondary" type="button" onClick={discard} disabled={agitatorSaving || !dirty}>Änderungen verwerfen</button>
                <button className="settings-primary" type="button" onClick={save} disabled={agitatorSaving || Boolean(validationError) || !dirty}>{agitatorSaving ? 'Wird gespeichert…' : 'Speichern'}</button>
            </SettingsActionBar>
        </div>
    );
}
