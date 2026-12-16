import React, {useMemo, useState} from 'react';
import {CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';
import {SettingsCard} from '../components/SettingsSection';
import {SettingsNumberField} from '../components/SettingsNumberField/SettingsNumberField';

export const thermalContexts = {
    waterHeatingLead: 'Einmaischwasser aufheizen',
    waterHoldingLead: 'Einmaischwasser bis zur Bestätigung halten',
    mashHeatingLead: 'Maische aufheizen',
    mashHoldingLead: 'Maischerast halten',
};
type Context = keyof typeof thermalContexts;

export const temperaturePreview = (target: number, width: number, lead: number, holding: boolean) => {
    const off = target - lead;
    const on = off - width;
    const start = holding ? on : on - 2;
    return {
        on, off,
        points: [
            {time: 0, temperature: start, heater: 1},
            {time: 2, temperature: off, heater: 0},
            {time: 3, temperature: Math.max(target, off + 0.3), heater: 0},
            {time: 5, temperature: holding ? on : target, heater: holding ? 1 : 0},
            {time: 7, temperature: holding ? off : target, heater: 0},
        ],
    };
};

export const TemperatureControlPreview = React.memo(({draft}: {draft: Record<string, string | boolean>}) => {
    const [context, setContext] = useState<Context>('mashHoldingLead');
    const [target, setTarget] = useState('65');
    const values = [target, draft.hysteresisWidth, draft[context]];
    const [targetValue, width, lead] = values.map(value => String(value ?? '').trim() ? Number(value) : NaN);
    const valid = [targetValue, width, lead].every(Number.isFinite) && width > 0 && lead >= 0;
    const holding = context.endsWith('HoldingLead');
    const model = useMemo(() => valid ? temperaturePreview(targetValue, width, lead, holding) : undefined,
        [targetValue, width, lead, holding, valid]);
    return <SettingsCard title="Schematische Vorschau">
        <p className="setting-description">Die Beispielkurve zeigt Schaltgrenzen und Nachlauf. Sie ändert keinen Prozesssollwert.</p>
        <div className="settings-fields settings-preview-fields">
            <label className="settings-select-field">Regelungskontext <select className="settings-select" value={context} onChange={event => setContext(event.target.value as Context)}>
                {Object.entries(thermalContexts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            <SettingsNumberField label="Beispiel-Solltemperatur" unit="°C" step={1} value={target} onChange={setTarget}/>
        </div>
        {model && <dl className="settings-metrics thermal-thresholds">
            <div><dt><i className="thermal-key threshold-on"/>Einschaltgrenze</dt><dd>{model.on.toFixed(2)} °C</dd></div>
            <div><dt><i className="thermal-key threshold-off"/>Ausschaltgrenze</dt><dd>{model.off.toFixed(2)} °C</dd></div>
        </dl>}
        <div className="thermal-settings-preview" aria-label="Beispielkurven für Temperatur und Heizung">
            <ResponsiveContainer width="100%" height="100%">
                <LineChart data={model?.points ?? []} margin={{top: 10, right: 4, bottom: 4, left: 0}}>
                    <CartesianGrid stroke="var(--border-default)" strokeDasharray="3 3"/>
                    <XAxis dataKey="time" type="number" hide/>
                    <YAxis yAxisId="temperature" domain={['dataMin - 1', 'dataMax + 1']} unit=" °C" width={76} tickCount={5} tickFormatter={value => Number(value.toFixed(3)).toString()}/>
                    <YAxis yAxisId="heater" orientation="right" width={36} domain={[-0.15, 3]} allowDataOverflow ticks={[0, 1]} tickFormatter={value => value === 1 ? 'Ein' : 'Aus'}/>
                    <Tooltip isAnimationActive={false} allowEscapeViewBox={{x: false, y: false}} labelFormatter={() => 'Beispielverlauf'}
                        formatter={(value, name) => [name === 'Heizanforderung' ? (value === 1 ? 'Ein' : 'Aus') : `${value} °C`, name]}/>
                    {model && <ReferenceArea yAxisId="temperature" y1={model.on} y2={model.off} fill="var(--accent)" fillOpacity={0.15}/>}
                    {model && <ReferenceLine yAxisId="temperature" y={model.on} stroke="var(--color-success)" strokeDasharray="4 4"/>}
                    {model && <ReferenceLine yAxisId="temperature" y={model.off} stroke="var(--text-secondary)" strokeDasharray="4 4"/>}
                    <Line yAxisId="temperature" dataKey="temperature" name="Temperatur" dot={false} isAnimationActive={false} strokeWidth={2} stroke="var(--color-warning)"/>
                    <Line yAxisId="heater" dataKey="heater" name="Heizanforderung" type="stepAfter" dot={false} isAnimationActive={false} strokeWidth={2} stroke="var(--color-info)"/>
                </LineChart>
            </ResponsiveContainer>
        </div>
        <ul className="thermal-legend" aria-label="Legende">
            <li><i className="thermal-key temperature-key"/>Beispieltemperatur</li>
            <li><i className="thermal-key demand-key"/>Heizanforderung</li>
        </ul>
        {model && lead + width >= 2 && <p className="settings-warning">Ein großer Vorlauf oder ein breites Schaltband kann die Temperatur beim Halten deutlich unter das Soll sinken lassen.</p>}
        {!model && <p role="status">Für die Vorschau gültige Zahlen für Sollwert, Hysterese und Vorlauf eingeben.</p>}
    </SettingsCard>;
});
