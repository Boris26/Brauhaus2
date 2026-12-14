import React from 'react';
import {CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';
import {FermentationAction, FermentationMeasurement} from '../../../../../model/Fermentation';
import {actionAmountLabel} from '../../../../../utils/fermentation';
import {COLOR_ACCENT, COLOR_INFO, COLOR_SUCCESS, COLOR_WARNING} from '../../../../../colors';
import '../FermentationCharts.css';
import {chartRowsWithGaps, FERMENTATION_CHART_MARGIN, FermentationChartWindow, fermentationChartWindow, formatFermentationTime} from '../../../../../utils/fermentationCharts';

interface Props { measurements: FermentationMeasurement[]; actions?: FermentationAction[]; initialRange?: FermentationChartRange; timeWindow?: FermentationChartWindow; }
interface ChartPoint { timestamp: number; label: string; beerTemperature?: number; ambientTemperature?: number; plato?: number; startsNewSegment?: boolean; segment?: number; }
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
const formatFermentationTooltip = (value: unknown, name: unknown): [string, string] => {
  const numeric = Number(value);
  const formatted = Number.isFinite(numeric) ? numeric.toLocaleString('de-DE', {maximumFractionDigits: 1}) : String(value ?? '–');
  return name === 'Plato' ? [`${formatted} °P`, 'Plato'] : [`${formatted} °C`, String(name)];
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

export const buildFermentationChartData = (measurements: FermentationMeasurement[]): ChartPoint[] => {
  const points = new Map<number, ChartPoint>();
  const pointFor = (measuredAt: string): ChartPoint | undefined => {
    const timestamp = Date.parse(measuredAt);
    if (!Number.isFinite(timestamp)) return undefined;
    const current = points.get(timestamp) ?? {timestamp, label: new Intl.DateTimeFormat('de-DE', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'}).format(new Date(timestamp))};
    points.set(timestamp, current); return current;
  };
  measurements.forEach(measurement => { const point = pointFor(measurement.measuredAt); if (!point) return; if (finite(measurement.beerTemperatureC)) point.beerTemperature = measurement.beerTemperatureC; if (finite(measurement.ambientTemperatureC)) point.ambientTemperature = measurement.ambientTemperatureC; if (finite(measurement.plato)) point.plato = measurement.plato; if (measurement.startsNewSegment) point.startsNewSegment = true; });
  let segment = 0;
  return Array.from(points.values()).sort((a, b) => a.timestamp - b.timestamp).map((point, index, values) => {
    if (index && (point.startsNewSegment || point.timestamp - values[index - 1].timestamp > 7.5 * 60_000)) segment++;
    return {...point, segment};
  });
};

export const buildFermentationActionMarkers = (actions: FermentationAction[] = []): ActionMarker[] => actions
  .filter(action => action.status === 'COMPLETED' && action.completedAt && Number.isFinite(Date.parse(action.completedAt)))
  .map(action => ({actionId: action.actionId, timestamp: Date.parse(action.completedAt as string), label: `${action.name || 'Zugabe'} ${actionAmountLabel(action.amount, action.unit) || ''}`.trim()}));

const FermentationMeasurementsChart: React.FC<Props> = React.memo(props => {
  const [range, setRange] = React.useState<FermentationChartRange>(() => props.initialRange ?? '24h');
  const window = props.timeWindow ?? fermentationChartWindow(range, Date.now(), props.measurements.map(value => Date.parse(value.measuredAt)));
  const visibleMeasurements = props.measurements.filter(value => Date.parse(value.measuredAt) >= window.from && Date.parse(value.measuredAt) <= window.to);
  const data = React.useMemo(() => chartRowsWithGaps(buildFermentationChartData(visibleMeasurements), window), [visibleMeasurements, window]);
  const actionMarkers = React.useMemo(() => buildFermentationActionMarkers(props.actions), [props.actions]);

  return <>
    <div className="fermentation-chart-heading">
      <h4 id="fermentation-history-title">Messwertverlauf</h4>
      {!props.timeWindow && <div className="fermentation-range-selector" role="group" aria-label="Zeitraum des Temperaturverlaufs">
        {CHART_RANGES.map(([value, label]) => <button key={value} type="button" className={range === value ? 'is-selected' : ''} aria-pressed={range === value} onClick={() => setRange(value)}>{label}</button>)}
      </div>}
    </div>
    {visibleMeasurements.length === 0 && <p>Keine Diagrammdaten im gewählten Zeitraum vorhanden.</p>}
      <div className="fermentation-history-chart" role="img" aria-label="Zeitlicher Verlauf von Temperatur und Plato">
        <ResponsiveContainer
          width="100%"
          height="100%"
          minWidth={0}
          minHeight={0}
          debounce={50}
        ><LineChart data={data} margin={FERMENTATION_CHART_MARGIN}>
          <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
          <XAxis dataKey="timestamp" type="number" scale="time" domain={[window.from, window.to]} ticks={window.ticks} interval={0} allowDataOverflow tickFormatter={formatFermentationTime} />
          <YAxis yAxisId="temperature" unit=" °C" width={72} />
          <YAxis yAxisId="plato" orientation="right" unit=" °P" width={72} />
          <Tooltip
            labelFormatter={value => formatDateTime(Number(value))}
            formatter={formatFermentationTooltip}
            contentStyle={TOOLTIP_CONTENT_STYLE}
            labelStyle={TOOLTIP_LABEL_STYLE}
            itemStyle={TOOLTIP_ITEM_STYLE}
            cursor={{stroke: 'var(--border-strong)', strokeDasharray: '3 3'}}
          />
          <Legend />
          {actionMarkers.filter(marker => marker.timestamp >= window.from && marker.timestamp <= window.to).map(marker => <ReferenceLine yAxisId="temperature" key={marker.actionId} x={marker.timestamp} stroke={COLOR_ACCENT} strokeDasharray="4 3" label={{value: marker.label, fill: COLOR_ACCENT, position: 'insideTopRight'}} />)}
          <Line yAxisId="temperature" type="linear" dataKey="beerTemperature" name="Biertemperatur" stroke={COLOR_SUCCESS} strokeWidth={2} connectNulls={false} dot={{r: 2}} activeDot={{r: 3}} isAnimationActive={false} />
          <Line yAxisId="temperature" type="linear" dataKey="ambientTemperature" name="Außentemperatur" stroke={COLOR_INFO} strokeWidth={2} connectNulls={false} dot={{r: 2}} activeDot={{r: 3}} isAnimationActive={false} />
          <Line yAxisId="plato" type="linear" dataKey="plato" name="Plato" stroke={COLOR_WARNING} strokeWidth={2} connectNulls={false} dot={{r: 2}} activeDot={{r: 3}} isAnimationActive={false} />
        </LineChart></ResponsiveContainer>
      </div>
  </>;
});
export default FermentationMeasurementsChart;
