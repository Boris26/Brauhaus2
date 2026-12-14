import React, {useLayoutEffect, useRef, useState} from 'react';
import './ProcessArrowBar.css';

type ArrowTone = 'neutral' | 'highlight' | 'success' | 'warning';

interface ArrowItem<Id extends string> {
  id: Id;
  label: string;
  status: string;
  icon: React.ReactNode;
  tone?: ArrowTone;
  dashed?: boolean;
  showStatus?: boolean;
  statusTooltip?: string;
  summary?: string;
  value?: string;
}

interface Props<Id extends string> {
  label: string;
  items: ArrowItem<Id>[];
  compact?: boolean;
  onSelect: (id: Id) => void;
}

const depth = 10;
const overlap = depth - 1;
const inset = 1.5;

export default function ProcessArrowBar<Id extends string>({label, items, compact = false, onSelect}: Props<Id>) {
  const barRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const minWidth = compact ? 184 : 256;
  const height = compact ? 36 : 54;
  const capacity = Math.max(1, Math.floor(width / minWidth));
  const rows = Math.max(1, Math.ceil(items.length / capacity));
  const columns = Math.max(1, Math.ceil(items.length / rows));

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    let measuredWidth = bar.getBoundingClientRect().width;
    setWidth(measuredWidth);
    if (typeof ResizeObserver === 'undefined') return;
    let frame: number | undefined;
    const observer = new ResizeObserver(([entry]) => {
      const nextWidth = entry.contentRect.width;
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      if (nextWidth === measuredWidth) {
        frame = undefined;
        return;
      }
      // Reflowing the rows changes the observed height. Commit outside observer delivery.
      frame = window.requestAnimationFrame(() => {
        frame = undefined;
        measuredWidth = nextWidth;
        setWidth(nextWidth);
      });
    });
    observer.observe(bar);
    return () => {
      observer.disconnect();
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, []);

  return <div ref={barRef} role="group" aria-label={label} className={`process-arrow-bar${compact ? ' is-compact' : ''}`}
    style={{'--arrow-depth': `${depth}px`, '--arrow-overlap': `${overlap}px`, '--arrow-height': `${height}px`,
      gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`} as React.CSSProperties}>
    {items.map((item, index) => {
      const firstInRow = index % columns === 0;
      const arrowWidth = (width > 0 ? width / columns : minWidth) + (firstInRow ? 0 : overlap);
      const shoulder = arrowWidth - inset - depth;
      const bottom = height - inset;
      // The tip and the next notch have parallel contours with space for both strokes.
      const outline = `M ${inset},${inset} H ${shoulder} L ${arrowWidth - inset},${height / 2} ${shoulder},${bottom} H ${inset}${firstInRow ? '' : ` L ${inset + depth},${height / 2}`} Z`;
      const title = [item.label, item.value].filter(Boolean).join(' · ');
      const accessibleLabel = [title, item.status, item.summary].filter(Boolean).join(' · ');
      return <button key={item.id} type="button" aria-haspopup="dialog" aria-label={accessibleLabel} title={item.statusTooltip ?? (item.showStatus ? accessibleLabel : title)}
        className={`process-arrow is-${item.tone ?? 'neutral'}${firstInRow ? ' is-row-start' : ''}${item.dashed ? ' is-dashed' : ''}`}
        onClick={() => onSelect(item.id)}>
        <svg className="process-arrow__shape" aria-hidden="true" focusable="false" viewBox={`0 0 ${arrowWidth} ${height}`} preserveAspectRatio="none">
          <path d={outline} vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="process-arrow__content">
          <span className="process-arrow__heading">
            <span className="process-arrow__icon" aria-hidden="true">{item.icon}</span>
            <strong className="process-arrow__label">{item.label}</strong>
            {item.value && <span className="process-arrow__value">· {item.value}</span>}
            {item.showStatus && <span className="process-arrow__status">{item.status}</span>}
          </span>
          {item.summary && <small className="process-arrow__summary">{item.summary}</small>}
        </span>
      </button>;
    })}
  </div>;
}
