import React from 'react';
import {OperationalSettingsSection} from '../../../model/OperationalSettings';
import {SettingsNumberField} from '../components/SettingsNumberField/SettingsNumberField';
import {OperationalDraft} from '../SettingsPage/operationalSettingsState';
import {invalidOperationalNumber, operationalFields} from '../state/operationalFields';

export function OperationalSection({section, draft, disabled, update, actions}: {
    section: Exclude<OperationalSettingsSection, 'temperatureControl'>;
    draft?: OperationalDraft;
    disabled: boolean;
    update: (section: OperationalSettingsSection, field: string, value: string | boolean) => void;
    actions: React.ReactNode;
}) {
    if (!draft) return null;
    return <div className="settings-stack">
        {section === 'audio' && <label className="settings-checks">
            <input type="checkbox" checked={draft.enabled === true} disabled={disabled}
                onChange={event => update(section, 'enabled', event.target.checked)}/> Lautsprecher
        </label>}
        <div className="settings-fields">
            {operationalFields[section].map(({key, label, unit, step, help}) => {
                const value = String(draft[key] ?? '');
                return <SettingsNumberField key={key} label={label} unit={unit} step={step} description={help}
                    disabled={disabled} invalid={!value.trim() || invalidOperationalNumber(section, key, Number(value))}
                    value={value} onChange={next => update(section, key, next)}/>;
            })}
        </div>
        {actions}
    </div>;
}
