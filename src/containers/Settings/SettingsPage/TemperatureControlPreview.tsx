import React, {useMemo, useState} from 'react';
import {CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';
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
    return <section aria-label="Vorschau der Temperaturregelung">
        <h3>Schematische Vorschau</h3>
        <p>Die Beispielkurve zeigt Schaltgrenzen und Nachlauf. Sie ändert keinen Prozesssollwert.</p>
        <div className="operational-fields">
            <label>Regelungskontext <select value={context} onChange={event => setContext(event.target.value as Context)}>
                {Object.entries(thermalContexts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            <SettingsNumberField label="Beispiel-Solltemperatur" unit="°C" step={1} value={target} onChange={setTarget}/>
        </div>
        {model && <p>Ein {model.on.toFixed(2)} °C · Aus {model.off.toFixed(2)} °C</p>}
        {model && lead + width >= 2 && <p className="settings-warning">Ein großer Vorlauf oder ein breites Schaltband kann die Temperatur beim Halten deutlich unter das Soll sinken lassen.</p>}
        {!model && <p role="status">Für die Vorschau gültige Zahlen für Sollwert, Hysterese und Vorlauf eingeben.</p>}
        <div className="thermal-settings-preview" aria-label="Beispielkurven für Temperatur und Heizung">
            <ResponsiveContainer width="100%" height="100%">
                <LineChart data={model?.points ?? []} margin={{right: 18}}>
                    <CartesianGrid strokeDasharray="3 3"/>
                    <XAxis dataKey="time" type="number" hide/>
                    <YAxis yAxisId="temperature" domain={['dataMin - 1', 'dataMax + 1']} unit=" °C"/>
                    <YAxis yAxisId="heater" orientation="right" domain={[0, 4]} ticks={[0, 1]} tickFormatter={value => value === 1 ? 'Ein' : 'Aus'}/>
                    <Tooltip labelFormatter={() => 'Beispielverlauf'}/>
                    {model && <ReferenceArea yAxisId="temperature" y1={model.on} y2={model.off} fill="var(--accent)" fillOpacity={0.15}/>}
                    {model && <ReferenceLine yAxisId="temperature" y={model.on} stroke="var(--color-info)" strokeDasharray="4 4"/>}
                    {model && <ReferenceLine yAxisId="temperature" y={model.off} stroke="var(--color-warning)" strokeDasharray="4 4"/>}
                    <Line yAxisId="temperature" dataKey="temperature" name="Temperatur" dot={false} isAnimationActive={false} stroke="var(--color-warning)"/>
                    <Line yAxisId="heater" dataKey="heater" name="Heizanforderung" type="stepAfter" dot={false} isAnimationActive={false} stroke="var(--color-info)"/>
                </LineChart>
            </ResponsiveContainer>
        </div>
    </section>;
});
