// Small SVG charts, no libraries.

import type { Allocation } from '../core/portfolio.js';
import { svg } from './dom.js';

const FALLBACK_COLORS = ['#7c6cff', '#00e5ff', '#ff6bd6', '#ffb84d', '#4dff9f', '#ff6b6b', '#6bb8ff', '#c4a3ff'];

export function colorFor(index: number, preset?: string): string {
  return preset ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length]!;
}

/** Donut chart. Slices smaller than 0.5% are merged into the remaining ring so the chart stays readable. */
export function donut(items: Allocation[], size = 168, thickness = 22): SVGElement {
  const r = (size - thickness) / 2;
  const c = size / 2;
  const circumference = 2 * Math.PI * r;
  const root = svg('svg', { width: size, height: size, viewBox: `0 0 ${size} ${size}`, role: 'img', class: 'donut' });
  root.append(svg('circle', { cx: c, cy: c, r, fill: 'none', stroke: 'var(--track)', 'stroke-width': thickness }));
  let offset = 0;
  items.forEach((item, i) => {
    if (item.share < 0.005) return;
    const length = Math.max(0, item.share * circumference - 2);
    root.append(
      svg('circle', {
        cx: c,
        cy: c,
        r,
        fill: 'none',
        stroke: colorFor(i, item.color),
        'stroke-width': thickness,
        'stroke-dasharray': `${length} ${circumference - length}`,
        'stroke-dashoffset': -offset,
        transform: `rotate(-90 ${c} ${c})`,
        'stroke-linecap': 'butt',
      }),
    );
    offset += item.share * circumference;
  });
  return root;
}

/** Area line chart for a series of numbers. */
export function areaChart(values: number[], width = 360, height = 110): SVGElement {
  const root = svg('svg', { width: '100%', height, viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: 'none', role: 'img', class: 'area-chart' });
  if (values.length < 2) return root;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 6;
  const x = (i: number) => (i / (values.length - 1)) * width;
  const y = (v: number) => height - pad - ((v - min) / span) * (height - pad * 2);
  const line = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${line} L${width},${height} L0,${height} Z`;
  const defs = svg('defs', null, svg('linearGradient', { id: 'zf-area', x1: 0, y1: 0, x2: 0, y2: 1 }, svg('stop', { offset: '0%', 'stop-color': '#7c6cff', 'stop-opacity': 0.45 }), svg('stop', { offset: '100%', 'stop-color': '#7c6cff', 'stop-opacity': 0 })));
  const stroke = svg('linearGradient', { id: 'zf-line', x1: 0, y1: 0, x2: 1, y2: 0 }, svg('stop', { offset: '0%', 'stop-color': '#7c6cff' }), svg('stop', { offset: '100%', 'stop-color': '#00e5ff' }));
  defs.append(stroke);
  root.append(defs, svg('path', { d: area, fill: 'url(#zf-area)' }), svg('path', { d: line, fill: 'none', stroke: 'url(#zf-line)', 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
  return root;
}
