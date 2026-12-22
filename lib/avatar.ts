/** The sidekick's face on a 24x24 grid. Used by the floating button and the panel; the icons are drawn to match. */
const NS = 'http://www.w3.org/2000/svg';
const SHAPES: [tag: string, attrs: Record<string, string | number>][] = [
  ['circle', { cx: 12, cy: 12, r: 9.5, fill: '#f4f6f1' }],
  ['rect', { x: 1.5, y: 7.4, width: 21, height: 7.4, rx: 3.7, fill: '#f2b632' }],
  ['ellipse', { class: 'eye', cx: 8.2, cy: 11.1, rx: 1.6, ry: 1.9, fill: '#14321f' }],
  ['ellipse', { class: 'eye', cx: 15.8, cy: 11.1, rx: 1.6, ry: 1.9, fill: '#14321f' }],
  ['path', { d: 'M9 17.2q3 2 6 0', fill: 'none', stroke: '#14321f', 'stroke-width': 1.4, 'stroke-linecap': 'round' }],
];
export function avatar(size: number): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': 'true' })) svg.setAttribute(k, String(v));
  for (const [tag, attrs] of SHAPES) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    svg.append(e);
  }
  return svg;
}
