import React from 'react';
import {ClippedActiveDot, FERMENTATION_VISUAL_X_AXIS_ID, gapLine, manualLine, isolatedDot, temperatureDomain, numericAxis} from '../../../../../utils/fermentationChartPresentation';
import {CartesianGrid, Legend, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';
import {FermentationAction, FermentationMeasurement} from '../../../../../model/Fermentation';
import {actionAmountLabel} from '../../../../../utils/fermentation';
import {COLOR_ACCENT, COLOR_INFO, COLOR_SUCCESS, COLOR_WARNING} from '../../../../../colors';
import '../FermentationCharts.css';
import {chartRowsWithGaps, FERMENTATION_CHART_MARGIN, FermentationChartWindow, measurementChartWindow, formatFermentationTime} from '../../../../../utils/fermentationCharts';
import {OriginalWortAnchor} from '../../../../../utils/fermentationPlato';

interface Props { originalWort?: OriginalWortAnchor; fermentationStartedAt?: string | null; measurements: FermentationMeasurement[]; actions?: FermentationAction[]; initialRange?: FermentationChartRange; timeWindow?: FermentationChartWindow; range?: FermentationChartRange; onRangeChange?: (range: FermentationChartRange) => void; }
interface ChartPoint { timestamp: number; label: string; beerTemperature?: number; ambientTemperature?: number; plato?: number; originalWort?: true; startsNewSegment?: boolean; segment?: number; sources?: Record<string, FermentationMeasurement['source']>; }
interface ActionMarker {actionId: string; timestamp: number; label: string;}
export type FermentationChartRange = '6h' | '24h' | '7d' | 'all';

const CHART_RANGES: [FermentationChartRange, string][] = [['6h', '6 h'], ['24h', '24 h'], ['7d', '7 Tage'], ['all', 'Alles']];
const RANGE_MS: Record<Exclude<FermentationChartRange, 'all'>, number> = {
  '6h': 6 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
};
const TOOLTIP_CONTENT_STYLE: React.CSSProperties = {
  background: 'var(--bg-input)',
  border: '1px solid var(--border-default)',
  borderRadius: 'var(--border-radius-medium)',
  boxShadow: '0 8px 20px rgba(0, 0, 0, .28)',
  color: 'var(--text-primary)',
  fontSize: '.78rem',
  padding: '6px 9px',
};
const TOOLTIP_LABEL_STYLE: React.CSSProperties = {
  color: 'var(--text-secondary)',
  fontWeight: 700,
  marginBottom: 4,
};
const TOOLTIP_ITEM_STYLE: React.CSSProperties = {padding: '1px 0'};

const finite = (value?: number | null): value is number => typeof value === 'number' && Number.isFinite(value);
const formatDateTime = (value: number): string => new Intl.DateTimeFormat('de-DE', {dateStyle: 'short', timeStyle: 'short'}).format(new Date(value));
const formatFermentationTooltip = (value: unknown, name: unknown, entry?: {payload?: ChartPoint}): [string, string] => {
  const numeric = Number(value);
  const formatted = Number.isFinite(numeric) ? numeric.toLocaleString('de-DE', {maximumFractionDigits: 1}) : String(value ?? '–');
  return name === 'Plato' ? [`${formatted} °P`, entry?.payload?.originalWort ? 'Stammwürze zum Gärbeginn' : 'Plato'] : [`${formatted} °C`, String(name)];
};

export const filterFermentationMeasurementsByRange = (measurements: FermentationMeasurement[], range: FermentationChartRange, now = Date.now()): FermentationMeasurement[] => {
  if (range === 'all') return measurements;
  const end = now;
  const start = end - RANGE_MS[range];
  return measurements.filter(measurement => {
    const timestamp = Date.parse(measurement.measuredAt);
    return Number.isFinite(timestamp) && timestamp >= start && timestamp <= end;
  });
};

export const buildFermentationChartData = (measurements: FermentationMeasurement[], originalWort?: OriginalWortAnchor): ChartPoint[] => {
  const points = new Map<number, ChartPoint>();
  const pointFor = (timestamp: number): ChartPoint | undefined => {
    if (!Number.isFinite(timestamp)) return undefined;
    const current = points.get(timestamp) ?? {timestamp, label: new Intl.DateTimeFormat('de-DE', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'}).format(new Date(timestamp))};
    points.set(timestamp, current); return current;
  };
  measurements.forEach(measurement => {
    const point = pointFor(Date.parse(measurement.measuredAt));
    if (!point) return;
    const values = {beerTemperature: measurement.beerTemperatureC, ambientTemperature: measurement.ambientTemperatureC, plato: measurement.plato};
    (Object.keys(values) as (keyof typeof values)[]).forEach(key => {
      const value = values[key];
      if (!finite(value)) return;
      point[key] = value;
      point.sources = {...point.sources, [key]: measurement.source};
    });
    if (measurement.startsNewSegment && (measurement.source === 'SENSOR' || finite(measurement.beerTemperatureC) || finite(measurement.ambientTemperatureC))) point.startsNewSegment = true;
  });
  if (originalWort) {
    const point = pointFor(originalWort.timestamp);
    if (point) {
      point.plato = originalWort.plato;
      point.originalWort = true;
    }
  }
  let segment = 0;
  return Array.from(points.values()).sort((a, b) => a.timestamp - b.timestamp).map((point, index) => {
    if (index && (point.startsNewSegment)) segment++;
    return {...point, segment};
  });
};

export const buildFermentationActionMarkers = (actions: FermentationAction[] = []): ActionMarker[] => actions
  .filter(action => action.status === 'COMPLETED' && action.completedAt && Number.isFinite(Date.parse(action.completedAt)))
  .map(action => ({actionId: action.actionId, timestamp: Date.parse(action.completedAt as string), label: `${action.name || 'Zugabe'} ${actionAmountLabel(action.amount, action.unit) || ''}`.trim()}));

const FermentationMeasurementsChart: React.FC<Props> = React.memo(props => {
  const [localRange, setRange] = React.useState<FermentationChartRange>(() => props.initialRange ?? '6h');
  const range = props.range ?? localRange;
  const {originalWort} = props;
  const fallbackWindow = React.useMemo(() => {
    const timestamps = props.measurements.map(value => Date.parse(value.measuredAt));
    if (originalWort) timestamps.push(originalWort.timestamp);
    return measurementChartWindow(range, timestamps, originalWort?.timestamp ?? Date.parse(props.fermentationStartedAt ?? ''));
  }, [range, props.measurements, props.fermentationStartedAt, originalWort]);
  const window = props.timeWindow ?? fallbackWindow;
  const visibleOriginalWort = originalWort && originalWort.timestamp >= window.from && originalWort.timestamp <= window.to ? originalWort : undefined;
  const visibleMeasurements = React.useMemo(() => props.measurements.filter(value => Date.parse(value.measuredAt) >= window.from && Date.parse(value.measuredAt) <= window.to), [props.measurements, window]);
  const tooltipData = React.useMemo(() => buildFermentationChartData(visibleMeasurements, visibleOriginalWort), [visibleMeasurements, visibleOriginalWort]);
  const data = React.useMemo(() => chartRowsWithGaps(tooltipData, window), [tooltipData, window]);
  // Plato has no sensor cadence; temperature segment markers do not split manual Plato.
  const platoData = React.useMemo(() => data.map(point => ({...point, segment: 0, startsNewSegment: false})), [data]);
  const platoDot = isolatedDot(platoData, "plato");
  const actionMarkers = React.useMemo(() => buildFermentationActionMarkers(props.actions), [props.actions]);

  const domain = temperatureDomain(data.flatMap(point => [point.beerTemperature, point.ambientTemperature]).filter(finite));
  const platoAxis = numericAxis(data.map(point => point.plato));
  const visibleActions = actionMarkers.filter(marker => marker.timestamp >= window.from && marker.timestamp <= window.to);
  // Three horizontal slots bound label density even on narrow charts; exact event lines remain.
  const actionGroups = new Map<number, ActionMarker[]>();
  visibleActions.forEach(marker => {
    const slot = Math.min(2, Math.floor((marker.timestamp - window.from) / (window.to - window.from) * 3));
    actionGroups.set(slot, [...(actionGroups.get(slot) ?? []), marker]);
  });
  return <>
    <div className="fermentation-chart-heading">
      <h4 id="fermentation-history-title">Messwertverlauf</h4>
      <div className="fermentation-chart-controls"><span className="fermentation-chart-info" tabIndex={0} role="note" aria-label="Darstellung des Messwertverlaufs" title="Stammwürze: gemessener Startwert zum Gärbeginn. Durchgezogen: reguläre Messwerte und lineare Verbindungen zwischen manuellen Messpunkten, auch bei großen Zeitabständen. Grau gestrichelt: nachgewiesene Messunterbrechung durch Segmentmarker. Fehlende Werte anderer Reihen und Zeitabstände sind keine Messpause. Verbindungen enthalten keine interpolierten Messwerte. Nummerierte Ereignisse: Details per Tooltip.">ⓘ</span><div className="fermentation-range-selector" role="group" aria-label="Zeitraum des Temperaturverlaufs">
        {CHART_RANGES.map(([value, label]) => <button key={value} type="button" className={range === value ? 'is-selected' : ''} aria-pressed={range === value} onClick={() => (props.onRangeChange ?? setRange)(value)}>{label}</button>)}
      </div></div>
    </div>
    {tooltipData.length === 0 && <p>Keine Diagrammdaten im gewählten Zeitraum vorhanden.</p>}
      <div className="fermentation-history-chart" role="img" aria-label="Zeitlicher Verlauf von Temperatur und Plato">
        <ResponsiveContainer
          width="100%"
          height="100%"
          minWidth={0}
          minHeight={0}
          debounce={50}
        ><LineChart data={tooltipData} margin={FERMENTATION_CHART_MARGIN}>
          <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
          <XAxis dataKey="timestamp" type="number" scale="time" domain={[window.from, window.to]} ticks={window.ticks} interval={0} allowDataOverflow tickFormatter={value => formatFermentationTime(value, window)} />
          <XAxis xAxisId={FERMENTATION_VISUAL_X_AXIS_ID} dataKey="timestamp" type="number" scale="time" domain={[window.from, window.to]} ticks={window.ticks} interval={0} allowDataOverflow hide />
          <YAxis allowDataOverflow yAxisId="temperature" unit=" °C" width={72} domain={domain} />
          <YAxis allowDataOverflow domain={platoAxis.domain} ticks={platoAxis.ticks} yAxisId="plato" orientation="right" unit=" °P" width={72} />
          <Tooltip
            isAnimationActive={false}
            allowEscapeViewBox={{x: false, y: false}}
            labelFormatter={value => formatDateTime(Number(value))}
            formatter={formatFermentationTooltip}
            contentStyle={TOOLTIP_CONTENT_STYLE}
            labelStyle={TOOLTIP_LABEL_STYLE}
            itemStyle={TOOLTIP_ITEM_STYLE}
            cursor={{stroke: 'var(--border-strong)', strokeDasharray: '3 3'}}
          />
          <Legend />
          {visibleActions.map(marker => <ReferenceLine yAxisId="temperature" key={marker.actionId} x={marker.timestamp} stroke={COLOR_ACCENT} strokeDasharray="4 3" />)}
          {Array.from(actionGroups.entries()).map(([slot, markers]) => <ReferenceLine key={`label-${slot}`} yAxisId="temperature" x={window.from + (slot + .5) / 3 * (window.to - window.from)} stroke="none" label={({viewBox}: any) => <g tabIndex={0} aria-label={markers.map(marker => `${formatDateTime(marker.timestamp)}: ${marker.label}`).join('; ')}><title>{markers.map(marker => `${formatDateTime(marker.timestamp)}: ${marker.label}`).join('\n')}</title><rect x={viewBox.x - 15} y={viewBox.y + 2} width={30} height={18} rx={4} fill="var(--bg-panel)" stroke={COLOR_ACCENT}/><text x={viewBox.x} y={viewBox.y + 15} textAnchor="middle" fill="var(--text-primary)" fontSize={11}>{slot + 1}{markers.length > 1 ? `×${markers.length}` : ''}</text></g>} />)}
          <Line xAxisId={FERMENTATION_VISUAL_X_AXIS_ID} data={data} yAxisId="temperature" type="linear" dataKey="beerTemperature" name="Biertemperatur" stroke={COLOR_SUCCESS} strokeWidth={2.5} connectNulls={false} dot={isolatedDot(data, "beerTemperature")} activeDot={<ClippedActiveDot r={3}/>} isAnimationActive={false} />
          <Line xAxisId={FERMENTATION_VISUAL_X_AXIS_ID} data={data} yAxisId="temperature" type="linear" dataKey="ambientTemperature" name="Außentemperatur" stroke={COLOR_INFO} strokeWidth={2.5} connectNulls={false} dot={isolatedDot(data, "ambientTemperature")} activeDot={<ClippedActiveDot r={3}/>} isAnimationActive={false} />
          <Line xAxisId={FERMENTATION_VISUAL_X_AXIS_ID} data={platoData} yAxisId="plato" type="linear" dataKey="plato" name="Plato" stroke={COLOR_WARNING} strokeWidth={2.5} connectNulls={false} dot={dot => dot.payload?.originalWort ? <React.Fragment key={dot.index} /> : platoDot(dot)} activeDot={<ClippedActiveDot r={3}/>} isAnimationActive={false} />
          {manualLine(data, 'beerTemperature', 'temperature', COLOR_SUCCESS)}
          {manualLine(data, 'ambientTemperature', 'temperature', COLOR_INFO)}
          {manualLine(platoData, 'plato', 'plato', COLOR_WARNING)}
          {manualLine(data, 'beerTemperature', 'temperature', COLOR_SUCCESS, 'regular')}
          {manualLine(data, 'ambientTemperature', 'temperature', COLOR_INFO, 'regular')}
          {gapLine(data, 'beerTemperature', 'temperature')}
          {gapLine(data, 'ambientTemperature', 'temperature')}
          {manualLine(platoData, 'plato', 'plato', COLOR_WARNING, 'regular')}
          {visibleOriginalWort && <ReferenceDot x={visibleOriginalWort.timestamp} y={visibleOriginalWort.plato} yAxisId="plato"
            ifOverflow="visible" r={5} fill={COLOR_WARNING} stroke="var(--bg-panel)" strokeWidth={2}
            label={{value: 'Stammwürze', position: 'right', fill: COLOR_WARNING}} />}
        </LineChart></ResponsiveContainer>
      </div>
  </>;
});
export default FermentationMeasurementsChart;
