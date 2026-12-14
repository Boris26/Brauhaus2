import React from 'react';
import {CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';
import {FermentationAction, FermentationMeasurement} from '../../../../../model/Fermentation';
import {actionAmountLabel} from '../../../../../utils/fermentation';
import {COLOR_ACCENT, COLOR_INFO, COLOR_SUCCESS, COLOR_WARNING} from '../../../../../colors';
import {chartRowsWithTimeAxis, FermentationChartDomain, fermentationTimeAxis, isolatedMeasurementDot, withinFermentationDomain} from '../../../../../utils/fermentationChartTime';
import '../FermentationCharts.css';

interface Props { measurements: FermentationMeasurement[]; actions?: FermentationAction[]; domain?: FermentationChartDomain; }
interface ChartPoint { timestamp: number; beerTemperature?: number; ambientTemperature?: number; plato?: number; }
interface ActionMarker {actionId: string; timestamp: number; label: string;}
// The firmware sends a temperature heartbeat every five minutes. Allow for conversion and send jitter.
const TEMPERATURE_GAP_MS = 7.5 * 60_000;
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

export const buildFermentationChartData = (measurements: FermentationMeasurement[], domain?: FermentationChartDomain): ChartPoint[] => {
  const points = new Map<number, ChartPoint>();
  for (const measurement of measurements) {
    const timestamp = Date.parse(measurement.measuredAt);
    if (!withinFermentationDomain(timestamp, domain)) continue;
    const point = points.get(timestamp) ?? {timestamp};
    if (finite(measurement.beerTemperatureC)) point.beerTemperature = measurement.beerTemperatureC;
    if (finite(measurement.ambientTemperatureC)) point.ambientTemperature = measurement.ambientTemperatureC;
    if (finite(measurement.plato)) point.plato = measurement.plato;
    points.set(timestamp, point);
  }
  return Array.from(points.values()).sort((a, b) => a.timestamp - b.timestamp).flatMap((point, index, sorted) => {
    const previous = sorted[index - 1];
    if (!previous || point.timestamp - previous.timestamp <= TEMPERATURE_GAP_MS) return [point];
    return [{timestamp: (previous.timestamp + point.timestamp) / 2}, point];
  });
};

export const buildFermentationActionMarkers = (actions: FermentationAction[] = []): ActionMarker[] => actions
  .filter(action => action.status === 'COMPLETED' && action.completedAt && Number.isFinite(Date.parse(action.completedAt)))
  .map(action => ({actionId: action.actionId, timestamp: Date.parse(action.completedAt as string), label: `${action.name || 'Zugabe'} ${actionAmountLabel(action.amount, action.unit) || ''}`.trim()}));

const FermentationMeasurementsChart: React.FC<Props> = React.memo(props => {
  const {domain} = props;
  const data = React.useMemo(() => buildFermentationChartData(props.measurements, domain), [props.measurements, domain]);
  const actionMarkers = React.useMemo(() => buildFermentationActionMarkers(props.actions).filter(marker => withinFermentationDomain(marker.timestamp, domain)), [props.actions, domain]);

  return <>
    {data.length === 0 && <p>Keine Temperatur- oder Plato-Werte im gewählten Zeitraum.</p>}
    {(domain || data.length > 0) && <div className="fermentation-history-chart" role="img" aria-label="Zeitlicher Verlauf von Temperatur und Plato">
        <ResponsiveContainer
          width="100%"
          height="100%"
          minWidth={0}
          minHeight={0}
          debounce={50}
        ><LineChart data={chartRowsWithTimeAxis(data, domain)} margin={{top: 8, right: 12, bottom: 8, left: 4}}>
          <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
          <XAxis dataKey="timestamp" type="number" scale="time" domain={domain ?? ['dataMin', 'dataMax']} allowDataOverflow minTickGap={30} {...fermentationTimeAxis(domain)} />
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
          {actionMarkers.map(marker => <ReferenceLine key={marker.actionId} x={marker.timestamp} stroke={COLOR_ACCENT} strokeDasharray="4 3" label={{value: marker.label, fill: COLOR_ACCENT, position: 'insideTopRight'}} />)}
          <Line yAxisId="temperature" type="linear" dataKey="beerTemperature" name="Biertemperatur" stroke={COLOR_SUCCESS} strokeWidth={2} connectNulls={false} dot={isolatedMeasurementDot(data, point => point?.beerTemperature)} activeDot={{r: 3}} isAnimationActive={false} />
          <Line yAxisId="temperature" type="linear" dataKey="ambientTemperature" name="Außentemperatur" stroke={COLOR_INFO} strokeWidth={2} connectNulls={false} dot={isolatedMeasurementDot(data, point => point?.ambientTemperature)} activeDot={{r: 3}} isAnimationActive={false} />
          <Line yAxisId="plato" type="linear" dataKey="plato" name="Plato" stroke={COLOR_WARNING} strokeWidth={2} connectNulls={false} dot={isolatedMeasurementDot(data, point => point?.plato)} activeDot={{r: 3}} isAnimationActive={false} />
        </LineChart></ResponsiveContainer>
      </div>}
  </>;
});
export default FermentationMeasurementsChart;
