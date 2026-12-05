import React from 'react';
import type {TemperatureLearningStatus} from '../../../model/OperationalSettings';
import {TemperatureControlPreview, thermalContexts} from '../SettingsPage/TemperatureControlPreview';
import {OperationalDraft} from '../SettingsPage/operationalSettingsState';
import {ThermalModelSummary} from './ThermalModelSummary';
import {invalidOperationalNumber} from '../state/operationalFields';
import {SettingsNumberField} from '../components/SettingsNumberField/SettingsNumberField';

export default function TemperatureControlSection({draft, adaptiveSupported, learning, resettingLearning, learningError,
    resetLearning, update, saving, actions}: {
    draft: OperationalDraft;
    adaptiveSupported: boolean;
    learning?: TemperatureLearningStatus;
    resettingLearning?: boolean;
    learningError?: string;
    resetLearning: () => void;
    update: (field: string, value: string | boolean) => void;
    saving: boolean;
    actions: React.ReactNode;
}) {
    const number = (field: string, label: string, unit: string, description: string | undefined, step: number) => {
        const value = String(draft[field] ?? '');
        return <SettingsNumberField value={value} label={label} unit={unit} description={description}
            step={step} disabled={saving} invalid={!value.trim() || invalidOperationalNumber('temperatureControl', field, Number(value))}
            onChange={next => update(field, next)}/>;
    };

    return <>
        <div className="settings-split settings-temperature-layout">
            <div className="settings-stack">
                <h2>Statische Regelung</h2>
                <div className="settings-fields">
                    {number('hysteresisWidth', 'Hysteresebreite', 'K', 'Abstand zwischen Ein- und Ausschaltgrenze.', 0.1)}
                </div>
                <div className="settings-stack">
                    <h3>Abschaltvorlauf</h3>
                    <p className="setting-description">Abstand der Ausschaltgrenze zur Solltemperatur.</p>
                    <div className="settings-fields">
                        {Object.entries(thermalContexts).map(([field, label]) => <React.Fragment key={field}>
                            {number(field, field === 'waterHoldingLead' ? 'Einmaischwasser halten' : label, 'K', undefined, 0.1)}
                        </React.Fragment>)}
                    </div>
                </div>
                <div className="settings-fields">
                    {number('minimumOnSeconds', 'Minimale Einschaltdauer', 's', 'Sicherheitsabschaltungen haben Vorrang.', 1)}
                    {number('minimumOffSeconds', 'Minimale Ausschaltdauer', 's', 'Wartezeit vor dem Wiedereinschalten.', 1)}
                </div>
                {adaptiveSupported && <div className="settings-stack settings-subsection">
                    <h2>Adaptive Regelung</h2>
                    <div className="settings-fields settings-checks">
                        <label><input type="checkbox" checked={draft.shadowEnabled === true}
                            disabled={saving} onChange={event => update('shadowEnabled', event.target.checked)}/> Shadow-Berechnung</label>
                        <label><input type="checkbox" checked={draft.adaptiveEnabled === true}
                            disabled={saving} onChange={event => update('adaptiveEnabled', event.target.checked)}/> Adaptive Abschaltung anfordern</label>
                    </div>
                    {draft.maximumAdaptiveLead !== undefined && number('maximumAdaptiveLead', 'Maximaler adaptiver Vorlauf', 'K', 'Die Anlage benötigt eine separate Hardware-Freigabe. Bis dahin gilt der statische Vorlauf.', 0.1)}
                    {learning && <>
                        <h3>Gültige Heizzyklen</h3>
                        <dl className="settings-metrics">
                            {(['WATER_HEATING', 'WATER_HOLDING', 'MASH_HEATING', 'MASH_HOLDING'] as const).map((context, index) =>
                                <div key={context}><dt>{['Wasser aufheizen', 'Wasser halten', 'Maische aufheizen', 'Maische halten'][index]}</dt>
                                    <dd>{learning?.validCycles[context] ?? 0}</dd></div>)}
                        </dl>
                        {!learning.durable && <p role="status">Die Lernhistorie ist derzeit nur im Arbeitsspeicher verfügbar.</p>}
                    </>}
                    <div><button type="button" className="settings-secondary" disabled={resettingLearning} onClick={() => resetLearning()}>Lernwerte zurücksetzen</button></div>
                    {learningError && <p role="alert" className="settings-error">{learningError}</p>}
                </div>}
                {!adaptiveSupported && <div className="settings-stack settings-subsection">
                    <h2>Adaptive Regelung</h2>
                    <p className="settings-warning" role="status">Die Steuerung meldet keine adaptive Regelung (ältere Version). Die statische Temperaturregelung bleibt unverändert.</p>
                </div>}
            </div>
            <div className="settings-stack settings-preview-column">
                <TemperatureControlPreview draft={draft}/>
                {learning?.model && <ThermalModelSummary model={learning.model}/>}
            </div>
        </div>
        {actions}
    </>;
}
