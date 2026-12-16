import React from 'react';
import {ClippedActiveDot, FERMENTATION_VISUAL_X_AXIS_ID, gapLine, isolatedDot, numericAxis} from '../../../../../utils/fermentationChartPresentation';
import {CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';
import {BubbleActivity} from '../../../../../model/Fermentation';
import {COLOR_ACCENT, COLOR_INFO} from '../../../../../colors';
import '../FermentationCharts.css';
import {chartRowsWithGaps, FERMENTATION_CHART_MARGIN, FermentationChartWindow, measurementChartWindow, formatFermentationTime} from '../../../../../utils/fermentationCharts';

export interface BubbleActivityChartPoint {
  timestamp: number;
  bubblesPerMinute: number | null;
  averagePressureDeltaPa: number | null;
  bubbleCount?: number;
  windowSeconds?: number;
  startsNewSegment?: boolean | null;
  segment?: number;
}

type BubbleActivityMeasurementPoint = BubbleActivityChartPoint & {bubbleCount: number; windowSeconds: number};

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

const localDateTime = (value: number): string => new Intl.DateTimeFormat('de-DE', {
  dateStyle: 'short', timeStyle: 'short',
}).format(new Date(value));

const normalizedBubbleActivity = (activity: BubbleActivity[]): BubbleActivityMeasurementPoint[] => activity
  .filter(value => Number.isFinite(Date.parse(value.windowEndedAt)) && Number.isFinite(value.bubbleCount) && Number.isFinite(value.windowSeconds) && value.windowSeconds > 0)
  .map(value => ({
    timestamp: Date.parse(value.windowEndedAt),
    bubblesPerMinute: value.bubbleCount * 60 / value.windowSeconds,
    averagePressureDeltaPa: typeof value.averagePressureDeltaPa === 'number' && Number.isFinite(value.averagePressureDeltaPa) ? value.averagePressureDeltaPa : null,
    bubbleCount: value.bubbleCount,
    windowSeconds: value.windowSeconds,
    startsNewSegment: value.startsNewSegment,
  }))
  .sort((left, right) => left.timestamp - right.timestamp);

export const buildBubbleActivityChartData = (activity: BubbleActivity[]): BubbleActivityChartPoint[] => {
  let segment = 0;
  return normalizedBubbleActivity(activity).map((point, index, points) => {
    const previous = points[index - 1];
    // A resumed window may contain samples on both sides of the pause: isolate it.
    if (previous && (point.startsNewSegment || (index > 1 && previous.startsNewSegment))) segment++;
    return {...point, segment};
  });
};

export const formatBubbleActivityTooltip = (value: unknown, name: unknown, item: any): [string, string] => {
  if (name === 'Differenzdruck') return [`${Number(value).toLocaleString('de-DE', {maximumFractionDigits: 2})} Pa`, 'Differenzdruck'];
  return [
    `${Number(value).toLocaleString('de-DE', {maximumFractionDigits: 2})} Blubbs/min${item.payload.bubbleCount !== undefined && item.payload.windowSeconds !== undefined ? ` · ${item.payload.bubbleCount.toLocaleString('de-DE')} Blubbs in ${item.payload.windowSeconds.toLocaleString('de-DE')} s aktiver Messzeit` : ''}${item.payload.startsNewSegment ? ' · Beginn eines Messabschnitts' : ''}`,
    'Blubbs/min',
  ];
};

/** Display-only trailing mean and deadband. Never mutates canonical activity rows. */
export const pressurePresentation = (points: BubbleActivityChartPoint[], smooth: boolean): BubbleActivityChartPoint[] => {
  if (!smooth) return points;
  let recent: number[] = [];
  return points.map((point, index) => {
    if (point.segment !== points[index - 1]?.segment || point.averagePressureDeltaPa === null) recent = [];
    if (point.averagePressureDeltaPa === null) return point;
    recent.push(point.averagePressureDeltaPa);
    if (recent.length > 5) recent.shift();
    const mean = recent.reduce((sum, value) => sum + value, 0) / recent.length;
    return {...point, averagePressureDeltaPa: Math.abs(mean) <= .1 ? 0 : mean};
  });
};

export class BubbleActivityChart extends React.PureComponent<{activity: BubbleActivity[]; timeWindow?: FermentationChartWindow; smoothPressure?: boolean}> {
  render() {
    const window = this.props.timeWindow ?? measurementChartWindow('all', this.props.activity.map(value => Date.parse(value.windowEndedAt)));
    const tooltipData = pressurePresentation(buildBubbleActivityChartData(this.props.activity), this.props.smoothPressure ?? true).filter(value => value.timestamp >= window.from && value.timestamp <= window.to);
    const data = chartRowsWithGaps(tooltipData, window);
    const bubbles = numericAxis(data.map(row => row.bubblesPerMinute), true);
    const pressure = numericAxis(data.map(row => row.averagePressureDeltaPa));
    return <div className="fermentation-bubble-chart" role="img" aria-label="Zeitlicher Verlauf der Gäraktivität in Blubbs pro Minute und des Differenzdrucks in Pascal">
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
        <YAxis domain={bubbles.domain} ticks={bubbles.ticks} allowDataOverflow yAxisId="bubbles" width={72} label={{value: 'Blubbs/min', angle: -90, position: 'insideLeft'}} allowDecimals />
        <YAxis domain={pressure.domain} ticks={pressure.ticks} allowDataOverflow yAxisId="pressure" orientation="right" width={72} label={{value: 'Δp (Pa)', angle: 90, position: 'insideRight'}} allowDecimals />
        <Tooltip
          isAnimationActive={false}
          allowEscapeViewBox={{x: false, y: false}}
          labelFormatter={value => localDateTime(Number(value))}
          formatter={formatBubbleActivityTooltip}
          contentStyle={TOOLTIP_CONTENT_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          cursor={{stroke: 'var(--border-strong)', strokeDasharray: '3 3'}}
        />
        <Legend />
        <Line xAxisId={FERMENTATION_VISUAL_X_AXIS_ID} data={data} yAxisId="bubbles" dataKey="bubblesPerMinute" name="Blubbs/min" type="linear" stroke={COLOR_INFO} strokeWidth={2.5} dot={isolatedDot(data, "bubblesPerMinute")} activeDot={<ClippedActiveDot r={4}/>} connectNulls={false} isAnimationActive={false} />
        <Line xAxisId={FERMENTATION_VISUAL_X_AXIS_ID} data={data} yAxisId="pressure" dataKey="averagePressureDeltaPa" name="Differenzdruck" type="linear" stroke={COLOR_ACCENT} strokeWidth={2.5} dot={isolatedDot(data, "averagePressureDeltaPa")} activeDot={<ClippedActiveDot r={4}/>} connectNulls={false} isAnimationActive={false} />
        {gapLine(data, 'bubblesPerMinute', 'bubbles')}
        {gapLine(data, 'averagePressureDeltaPa', 'pressure')}
      </LineChart></ResponsiveContainer>
    </div>;
  }
}

export default BubbleActivityChart;
