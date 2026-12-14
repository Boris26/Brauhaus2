import React from 'react';
import {
    CartesianGrid,
    Line,
    LineChart,
    ReferenceArea,
    ReferenceLine,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis
} from 'recharts';
import {Beer} from '../../../model/Beer';
import {BrewingStatus} from '../../../model/brewingStatus.types';
import {TimeFormatter} from '../../../utils/TimeFormatter';
import {buildTemperatureTimelineModel, projectTemperatureTimeline, TemperatureTimelineModel} from './temperatureTimelineModel';
import {TimelineMeasurement} from '../../../utils/DataCollector/dataCollector';
import './ProductionTemperatureTimeline.css';
import {TimeAnchorState} from '../../../utils/brewingStatus/streams';
import {useProcessDisplayTime} from '../../../utils/brewingStatus/useProcessDisplayTime';
import {RecordedPhase, TimelineClock} from '../../../model/ProcessTimeline';
import {ForecastComparison} from '../../../model/ThermalForecast';
import {PhaseForecastComparison} from './BrewForecastPanel';

interface ProductionTemperatureTimelineProps {
    selectedBeer?: Beer;
    brewingStatus?: BrewingStatus;
    measurements: readonly TimelineMeasurement[];
    phases?: readonly RecordedPhase[];
    history?: TimelineClock;
    historyError?: string;
    fallbackTemperature: number;
    displayNowSeconds?: number;
    displayCurrentStepElapsedSeconds?: number;
    forecastComparisons?: readonly ForecastComparison[];
}

const contextLabels: Record<string, string> = {
    WATER_HEATING: 'Einmaischwasser aufheizen', WATER_HOLDING: 'Einmaischwasser halten',
    MASH_HEATING: 'Maische aufheizen', MASH_HOLDING: 'Maischerast halten',
};

export const LiveProductionTemperatureTimeline = React.memo(({timeAnchor, stale, ...props}: ProductionTemperatureTimelineProps & {timeAnchor?: TimeAnchorState; stale?: boolean}) => {
    const time = useProcessDisplayTime(props.brewingStatus, timeAnchor, stale);
    return <ProductionTemperatureTimeline {...props} displayNowSeconds={time.processElapsedSeconds} displayCurrentStepElapsedSeconds={time.stepElapsedSeconds} />;
});

export class ProductionTemperatureTimeline extends React.Component<ProductionTemperatureTimelineProps> {
    state = {showThermal: true};
    private cached?: {beer?: Beer; status?: BrewingStatus; measurements: readonly TimelineMeasurement[]; phases?: readonly RecordedPhase[]; fallback: number; model: TemperatureTimelineModel};
    formatAxisTime = (elapsedSeconds: number): string => {
        return TimeFormatter.formatSecondsToHMS(Math.max(0, elapsedSeconds));
    }

    renderEmptyState = (): React.ReactNode => {
        return <div className="temperatureTimeline__empty">Noch keine Rezept- oder Temperaturdaten für die Timeline vorhanden.</div>;
    }

    private thermalOverlayCache?: {
        points: TemperatureTimelineModel['points'];
        bands: {start: number; end: number; on: number; off: number}[];
        mashInMarkers: TemperatureTimelineModel['points'];
    };

    private thermalOverlay(points: TemperatureTimelineModel['points']) {
        if (this.thermalOverlayCache?.points === points) return this.thermalOverlayCache;
        const bands: {start: number; end: number; on: number; off: number}[] = [];
        points.forEach((point, index) => {
            const next = points[index + 1];
            if (point.switchOn === undefined || point.switchOff === undefined || !next?.thermal
                || next.thermal.context !== point.thermal?.context) return;
            const last = bands.at(-1);
            if (last && last.end === point.elapsedSeconds && last.on === point.switchOn && last.off === point.switchOff) {
                last.end = next.elapsedSeconds;
            } else bands.push({start: point.elapsedSeconds, end: next.elapsedSeconds, on: point.switchOn, off: point.switchOff});
        });
        this.thermalOverlayCache = {points, bands, mashInMarkers: points.filter(point => point.mashIn)};
        return this.thermalOverlayCache;
    }

    render() {
        if (!this.cached || this.cached.beer !== this.props.selectedBeer || this.cached.status !== this.props.brewingStatus
            || this.cached.measurements !== this.props.measurements || this.cached.phases !== this.props.phases || this.cached.fallback !== this.props.fallbackTemperature) {
            this.cached = {beer: this.props.selectedBeer, status: this.props.brewingStatus, measurements: this.props.measurements,
                fallback: this.props.fallbackTemperature, phases: this.props.phases,
                model: buildTemperatureTimelineModel(this.props.selectedBeer, this.props.brewingStatus, this.props.measurements, this.props.fallbackTemperature, {
                    measurementsOrderedByCollection: true,
                    phases: this.props.phases,
                    historyClock: this.props.history,
                })};
        }
        const model = this.cached.model;
        const {points} = model;
        const hasThermal = points.some(point => point.thermal);
        const showThermal = hasThermal && this.state.showThermal;
        const {bands, mashInMarkers} = this.thermalOverlay(points);
        const activeThermal = this.props.brewingStatus?.process.state === 'ACTIVE' ? points.at(-1)?.thermal : undefined;
        const clockSeconds = this.props.history && !this.props.brewingStatus?.timeline ? this.props.history.processElapsedSeconds
            : this.props.displayNowSeconds ?? this.props.brewingStatus?.timeline?.processElapsedSeconds ?? this.props.brewingStatus?.elapsedTime;
        const nowSeconds = Math.max(0, clockSeconds === undefined ? model.nowSeconds : model.clockOffsetSeconds + clockSeconds);
        const {steps, endSeconds, axisEndSeconds, axisTicks} = projectTemperatureTimeline(model, nowSeconds, this.props.displayCurrentStepElapsedSeconds);
        const progressPercent = this.props.brewingStatus?.process.state === 'FINISHED' ? 100 : Math.min(100, nowSeconds * 100 / Math.max(endSeconds, 1));
        const history = this.props.history ?? this.props.brewingStatus?.timeline;
        const hasChartData = steps.length > 0 || points.some((point) => point.actualTemperature != null || point.targetTemperature != null);

        return (
            <section className="temperatureTimeline" aria-label="Temperatur-Timeline">
                <div className="temperatureTimeline__header">
                    <div className="temperatureTimeline__titleArea">
                        <h3 className="temperatureTimeline__title">Temperaturverlauf</h3>
                        <div className="temperatureTimeline__legend" aria-label="Temperaturkurven">
                            <span className="temperatureTimeline__legendActual">Isttemperatur</span>
                            <span className="temperatureTimeline__legendTarget">Zieltemperatur</span>
                            {hasThermal && <label><input type="checkbox" checked={this.state.showThermal} onChange={event => this.setState({showThermal: event.target.checked})}/> Schaltgrenzen und Heizung</label>}
                        </div>
                    </div>
                    <div className="temperatureTimeline__progress" aria-label={`Braufortschritt ${Math.round(progressPercent)} Prozent`}>
                        <span>Fortschritt: {Math.round(progressPercent)}%</span>
                        <div className="temperatureTimeline__progressTrack">
                            <div className="temperatureTimeline__progressBar" style={{width: `${progressPercent}%`}} />
                        </div>
                    </div>
                </div>
                {showThermal && activeThermal && <p className="temperatureTimeline__legend">
                    {contextLabels[activeThermal.context]} · Vorlauf {activeThermal.effectiveLead.toFixed(2)} K
                    {activeThermal.mode === 'SHADOW' && ' · Shadow'}
                    {activeThermal.mode === 'ADAPTIVE' && (activeThermal.learningStatus === 'READY' ? ' · Adaptiv' : ' · Statischer Fallback')}
                </p>}
                {history?.origin === 'RECOVERY' && <small>Der aufgezeichnete Zeitverlauf beginnt mit der Wiederaufnahme.</small>}
                {history && !this.props.brewingStatus?.timeline && <small>Historie des zuletzt aufgezeichneten Brauvorgangs. Die Prozesszeit ist angehalten.</small>}
                {!!history?.retentionVersion && <small>Ältere Messdetails wurden aufgrund der Historienbegrenzung entfernt.</small>}
                {history && !history.durable && <small role="status">Die Messhistorie ist derzeit nur im Arbeitsspeicher verfügbar.</small>}
                {this.props.historyError && <small role="status">{this.props.historyError}</small>}
                <PhaseForecastComparison phases={this.props.brewingStatus?.forecastComparisons ?? this.props.forecastComparisons ?? []}/>
                {!hasChartData ? this.renderEmptyState() : (
                    <div className="temperatureTimeline__chart">
                        <ResponsiveContainer width="100%" height="100%" debounce={100}>
                            <LineChart data={points} margin={{top: 18, right: 28, bottom: 14, left: 4}}>
                                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.18)" />
                                <XAxis
                                    dataKey="elapsedSeconds"
                                    type="number"
                                    scale="linear"
                                    domain={[0, axisEndSeconds]}
                                    ticks={axisTicks}
                                    interval={0}
                                    allowDataOverflow
                                    minTickGap={12}
                                    tickFormatter={this.formatAxisTime}
                                    stroke="var(--text-primary)"
                                />
                                <YAxis yAxisId="temperature" domain={[0, 110]} unit="°C" tickCount={6} stroke="var(--text-primary)" />
                                <YAxis yAxisId="heater" hide={!showThermal} orientation="right" domain={[0, 5]} ticks={[0, 1]} tickFormatter={value => value ? 'Ein' : 'Aus'} />
                                <Tooltip isAnimationActive={false} allowEscapeViewBox={{x: false, y: false}} labelFormatter={(value, payload) => {
                                    const point = payload?.[0]?.payload;
                                    const thermal = point?.thermal;
                                    const context = thermal ? contextLabels[thermal.context] : undefined;
                                    const applied = thermal ? ` · Vorlauf ${thermal.effectiveLead.toFixed(2)} K (statisch ${thermal.staticLead.toFixed(2)} K)` : '';
                                    const lead = typeof thermal?.suggestedLead === 'number' ? ` · Lernvorlauf ${thermal.suggestedLead.toFixed(2)} K` : '';
                                    const overrun = typeof thermal?.observedOverrun === 'number' ? ` · Nachlauf ${thermal.observedOverrun.toFixed(2)} K` : '';
                                    return [this.formatAxisTime(Number(value)), context, thermal?.learningStatus].filter(Boolean).join(' · ') + applied + lead + overrun;
                                }} formatter={(value, name) => [String(name).startsWith('Heiz')
                                    ? Number(value) === 1 ? 'Ein' : 'Aus' : `${Number(value).toFixed(1)} °C`, name]} />
                                {showThermal && bands.map(band => <ReferenceArea key={band.start} yAxisId="temperature" x1={band.start} x2={band.end} y1={band.on} y2={band.off} fill="var(--accent)" fillOpacity={0.15} strokeOpacity={0} />)}
                                {showThermal && mashInMarkers.map(point => <ReferenceLine key={`mash-in-${point.measurementSequence}`} yAxisId="temperature" x={point.elapsedSeconds} stroke="var(--accent)" label="Einmaischen" />)}
                                {steps.map((step, index) => (
                                    <ReferenceArea yAxisId="temperature" key={step.id ?? `${index}-${step.name}`} x1={step.startSeconds} x2={step.endSeconds} fill={index % 2 === 0 ? 'rgba(76, 175, 80, 0.10)' : 'rgba(33, 150, 243, 0.10)'} stroke="rgba(255,255,255,0.18)" label={step.showLabel ? {value: step.name, position: 'insideTop', fill: 'var(--text-primary)', fontSize: 11} : undefined} />
                                ))}
                                {steps.map((step, index) => (
                                    <ReferenceLine yAxisId="temperature" key={`${step.id ?? `${index}-${step.name}`}-end`} x={step.endSeconds} stroke="rgba(255,255,255,0.24)" strokeDasharray="4 4" />
                                ))}
                                <ReferenceLine yAxisId="temperature" x={nowSeconds} stroke="var(--accent)" strokeWidth={2} label={{value: 'Jetzt', position: 'top', fill: 'var(--accent)', fontSize: 12}} />
                                <Line yAxisId="temperature" type="linear" dataKey="actualTemperature" name="Isttemperatur" stroke="var(--color-warning)" strokeWidth={2} dot={false} isAnimationActive={false} connectNulls={false} />
                                <Line yAxisId="temperature" type="stepAfter" dataKey="targetTemperature" name="Zieltemperatur" stroke="var(--color-success)" strokeWidth={1.5} strokeOpacity={0.8} dot={false} isAnimationActive={false} connectNulls />
                                {showThermal && <>
                                    <Line yAxisId="temperature" type="stepAfter" dataKey="switchOn" name="Einschaltgrenze" stroke="var(--color-info)" dot={false} isAnimationActive={false} />
                                    <Line yAxisId="temperature" type="stepAfter" dataKey="switchOff" name="Ausschaltgrenze" stroke="var(--accent)" dot={false} isAnimationActive={false} />
                                    <Line yAxisId="heater" type="stepAfter" dataKey="heaterCommand" name="Heizungsbefehl" stroke="var(--color-warning)" strokeWidth={2} dot={false} isAnimationActive={false} />
                                    <Line yAxisId="heater" type="stepAfter" dataKey="heaterRequest" name="Heizanforderung" stroke="var(--color-info)" strokeDasharray="4 2" dot={false} isAnimationActive={false} />
                                    <Line yAxisId="heater" type="stepAfter" dataKey="heaterFeedback" name="Heizungsrückmeldung" stroke="var(--color-success)" dot={false} isAnimationActive={false} />
                                </>}
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                )}
            </section>
        );
    }
}
