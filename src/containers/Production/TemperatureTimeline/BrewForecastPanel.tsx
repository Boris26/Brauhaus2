import React, {useEffect, useRef, useState} from 'react';
import {Beer} from '../../../model/Beer';
import {BrewForecast, BrewForecastRequest, ForecastComparison, LiveThermalForecast} from '../../../model/ThermalForecast';
import {mapBeerToBrewingData} from '../../../utils/productionRecipe';
import {SettingsNumberField} from '../../Settings/components/SettingsNumberField/SettingsNumberField';

const duration = (seconds: number) => seconds < 60 ? '< 1 min' : `ca. ${Math.round(seconds / 60)} min`;
const signedDuration = (seconds: number) => seconds === 0 ? '0 min' : `${seconds < 0 ? '−' : '+'}${duration(Math.abs(seconds))}`;
const elapsed = (seconds: number) => `${Math.round(seconds / 60)} min nach Start`;
const endTime = (value: string | null | undefined, seconds: number) => value && Number.isFinite(Date.parse(value))
    ? `ca. ${new Date(value).toLocaleTimeString('de-DE', {hour: '2-digit', minute: '2-digit'})} Uhr` : elapsed(seconds);
const reasons: Record<string, string> = {
    PAUSED: 'Brauvorgang pausiert', STALE_MEASUREMENTS: 'Keine aktuellen Messwerte',
    COASTING: 'Nachlauf wird abgewartet', NO_PROGRESS: 'Kein plausibler Temperaturanstieg',
    SENSOR_OR_SAFETY: 'Messwert oder Heizfreigabe fehlt', MISSING_TEMPERATURE: 'Start- oder Zieltemperatur unbekannt',
    UNKNOWN_CONTEXT: 'Menge oder Rührwerkszustand unbekannt', INSUFFICIENT_DATA: 'Zu wenige passende Messungen',
    UNVALIDATED_RANGE: 'Temperaturbereich ohne passende Messungen', MANUAL_PHASE: 'Manueller oder unmodellierter Schritt',
};
const sources: Record<string, string> = {
    LIVE: 'Aktuelle Messreihe', BREW: 'Frühere Sude', CALIBRATION: 'Wasserkalibrierung', MIXED: 'Kalibrierung und Sude',
    RECIPE: 'Rezeptzeit', TARGET_ALREADY_REACHED: 'Ziel bereits erreicht',
};
const interval = (low?: number | null, high?: number | null) => low != null && high != null && high > 0
    ? ` (${Math.max(0, Math.floor(low / 60))}–${Math.ceil(high / 60)} min)` : '';

export const BrewForecastPreview = ({beer, currentTemperature, actualWater, agitator}: {
    beer: Beer; currentTemperature: number | null; actualWater?: number;
    agitator?: Pick<BrewForecastRequest, 'agitatorState' | 'agitatorSpeed'>;
}) => {
    const [preview, setPreview] = useState<{beer: Beer; forecast: BrewForecast}>();
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [mashStart, setMashStart] = useState('');
    const request = useRef(0);

    useEffect(() => {
        setLoading(false);
        setError('');
        return () => {request.current += 1;};
    }, [beer]);

    const calculate = async () => {
        const {brewingData} = mapBeerToBrewingData(beer);
        if (!brewingData) {
            setError('Für dieses Rezept fehlen gültige Brauschritte.');
            return;
        }
        const id = ++request.current;
        setLoading(true);
        setError('');
        try {
            const {ThermalRepository} = await import('../../../repositorys/ThermalRepository');
            const forecast = await ThermalRepository.forecast({
                recipe: brewingData, startTemperature: currentTemperature,
                waterLiters: actualWater ?? beer.mashVolume,
                maltKg: beer.malts?.reduce((sum, malt) => sum + malt.quantity / 1000, 0),
                mashStartTemperature: mashStart === '' ? undefined : Number(mashStart),
                ...agitator,
            });
            if (request.current === id) setPreview({beer, forecast});
        } catch {
            if (request.current === id) setError('Die Zeitprognose ist derzeit nicht verfügbar.');
        } finally {
            if (request.current === id) setLoading(false);
        }
    };
    const forecast = preview?.beer === beer ? preview.forecast : undefined;
    return <details>
        <summary>Aufheiz- und Brauzeitprognose</summary>
        <SettingsNumberField label="Maischetemperatur nach Malzzugabe (optional)" unit="°C" step={1} value={mashStart}
            description="Geschätzte Ausgangstemperatur für die erste Rast." onChange={setMashStart}/>
        <button type="button" className="settings-secondary" disabled={loading} onClick={() => void calculate()}>Zeitprognose berechnen</button>
        {error && <p role="alert">{error}</p>}
        {forecast && <>
            <p>{forecast.totalSeconds == null ? `Bekannte Dauer ${duration(forecast.knownSeconds)}. Gesamtdauer offen.`
                : `Geschätzte Gesamtdauer ${duration(forecast.totalSeconds)}`}</p>
            <ul>{forecast.phases.map((phase, index) => <li key={index}>{phase.name} · {phase.seconds == null
                ? reasons[phase.reason ?? ''] ?? 'Dauer offen'
                : `${phase.seconds === 0 ? '0 min' : duration(phase.seconds)}${interval(phase.lowerSeconds, phase.upperSeconds)} · ${sources[phase.source ?? ''] ?? 'Modell'}`}</li>)}</ul>
        </>}
    </details>;
};

export const LiveForecastReadout = React.memo(({forecast, stale}: {forecast?: LiveThermalForecast; stale?: boolean}) => {
    if (!forecast) return null;
    if (stale) return <p role="status">Die Aufheizprognose ist veraltet.</p>;
    if (forecast.remainingSeconds == null) return <p role="status">Aufheizprognose ausgesetzt · {reasons[forecast.reason ?? ''] ?? 'Daten fehlen'}</p>;
    return <div aria-label="Aktuelle Aufheizprognose">
        <p>Bis zur Zieltemperatur {duration(forecast.remainingSeconds)}{interval(forecast.lowerSeconds, forecast.upperSeconds)}
            {forecast.source && ` · ${sources[forecast.source] ?? 'Anlagenmodell'}`}
            {typeof forecast.sampleCount === 'number' && forecast.sampleCount > 0 && ` · ${forecast.sampleCount} Messfenster`}</p>
        <p>{forecast.originalEndSeconds != null ? `Ursprünglich ${endTime(forecast.originalEndAt, forecast.originalEndSeconds)}` : 'Ursprüngliche Prognose offen'}
            {forecast.currentEndSeconds != null && ` · Aktuell ${endTime(forecast.currentEndAt, forecast.currentEndSeconds)}`}
            {forecast.deviationSeconds != null && ` · Abweichung ${signedDuration(forecast.deviationSeconds)}`}</p>
    </div>;
});

export const PhaseForecastComparison = ({phases}: {phases: readonly ForecastComparison[]}) =>
    phases.length > 0 ? <details>
        <summary>Prognose und gemessene Aufheizdauer</summary>
        <ul>{phases.map(phase => <li key={phase.phaseSequence}>{phase.stepName ?? 'Aufheizen'} ·
            Prognose {phase.original.seconds != null ? duration(phase.original.seconds) : 'offen'} ·
            Ist {phase.actualSeconds != null ? duration(phase.actualSeconds) : 'offen'}
            {phase.errorSeconds != null && ` · ${signedDuration(phase.errorSeconds)}`}</li>)}</ul>
    </details> : null;
