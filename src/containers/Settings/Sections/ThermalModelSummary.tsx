import React, {useState} from 'react';
import {saveAs} from 'file-saver';
import {ThermalRepository} from '../../../repositorys/ThermalRepository';
import type {ThermalModelStatus} from '../../../model/ThermalForecast';

export const ThermalModelSummary = ({model}: {model: ThermalModelStatus}) => {
    const [download, setDownload] = useState<'idle' | 'loading' | 'error'>('idle');
    return <details className="settings-model settings-card-surface">
        <summary>Thermisches Anlagenmodell</summary>
        {Object.entries(model.rampSegmentsByContext).map(([context, count]) => <p key={context}>
            {context === 'WATER_HEATING' ? 'Wasser aufheizen' : 'Maische aufheizen'} · {count} aktuelle Messfenster</p>)}
        {model.profiles.map(profile => <p key={profile.id}>
            {new Date(profile.observedAt).toLocaleDateString('de-DE')} · {profile.parameters.waterLiters} L Wasser ·
            {profile.parameters.targetTemperature} °C · {profile.quality.rampSegments} Aufheizfenster · {profile.quality.validCycles} gültige Zyklen
        </p>)}
        <p>{model.comparedPhases} Aufheizzeiten verglichen
            {model.meanAbsoluteErrorSeconds !== null && ` · mittlere absolute Abweichung ${model.meanAbsoluteErrorSeconds} s`}</p>
        <button type="button" className="settings-secondary" disabled={download === 'loading'} onClick={() => {
            setDownload('loading');
            void ThermalRepository.modelExport().then(file => {
                saveAs(file, 'thermisches-anlagenmodell.json');
                setDownload('idle');
            }).catch(() => setDownload('error'));
        }}>Anlagenmodell exportieren</button>
        {download === 'error' && <p role="alert">Das Anlagenmodell konnte nicht heruntergeladen werden.</p>}
    </details>;
};
