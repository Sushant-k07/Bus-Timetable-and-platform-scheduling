// DepotParts.jsx: the pieces of the isometric depot scene. Each part is
// plain SVG; details (windows, wheels, signs) are drawn flat and mapped onto
// a face with the side / front / flat matrices from iso.js.

import { boxFaces, flat, front, p, side, step } from './iso.js';

// Box: one shaded isometric box; `tone` picks the colour family.
export function Box({ x, y, z = 0, w, d, h, tone = 'steel', className = '' }) {
  const f = boxFaces(x, y, z, w, d, h);
  return (
    <g className={`iso-box tone-${tone} ${className}`}>
      <polygon className="f-left" points={f.left} />
      <polygon className="f-right" points={f.right} />
      <polygon className="f-top" points={f.top} />
    </g>
  );
}

// Bus: body, window row, door, stripe, wheels, windshield + headlights (or
// rear window + tail lights when driving away), route sign, roof unit.
// It drives `units` along its road; `away` = driving towards -x.
export function Bus({ x, y, units, delay, away, tone, hover }) {
  const w = 2.3; const d = 0.85; const h = 1; const z = 0.18;
  const { dx, dy } = step(units * (away ? -1 : 1));
  const panes = [0.35, 0.72, 1.09, 1.46];
  return (
    <g className="iso-bus hot" style={{ '--dx': `${dx}px`, '--dy': `${dy}px`, animationDelay: delay }} {...hover}>
      <Box x={x} y={y} z={z} w={w} d={d} h={h} tone={tone} />
      <g transform={side(x, y + d, z)}>
        <rect className="bus-stripe" x="0" y="0.3" width={w} height="0.07" />
        {panes.map((u) => <rect key={u} className="bus-glass" x={u} y="0.48" width="0.32" height="0.34" rx="0.04" />)}
        <rect className="bus-door" x={away ? 0.06 : w - 0.42} y="0.08" width="0.3" height="0.76" rx="0.03" />
        {[0.48, w - 0.62].map((u) => (
          <g key={u}><circle className="bus-wheel" cx={u} cy="0.02" r="0.19" /><circle className="bus-hub" cx={u} cy="0.02" r="0.08" /></g>
        ))}
      </g>
      <g transform={front(x + w, y, z)}>
        <rect className="bus-glass" x="0.08" y={away ? 0.5 : 0.42} width={d - 0.16} height={away ? 0.3 : 0.42} rx="0.04" />
        <rect className="bus-sign" x="0.18" y="0.88" width={d - 0.36} height="0.08" />
        <circle className={away ? 'bus-tail' : 'bus-light'} cx="0.14" cy="0.17" r="0.06" />
        <circle className={away ? 'bus-tail' : 'bus-light'} cx={d - 0.14} cy="0.17" r="0.06" />
      </g>
      <Box x={x + 0.7} y={y + 0.2} z={z + h} w={0.8} d={0.45} h={0.14} tone="roof" />
    </g>
  );
}

// Tree: small trunk and a round canopy with a highlight.
export function Tree({ x, y, s = 1 }) {
  const [cx, cy] = p(x + 0.1, y + 0.1, 0.55 + 0.45 * s);
  return (
    <g className="tree">
      <Box x={x} y={y} w={0.2} d={0.2} h={0.6} tone="trunk" />
      <circle className="tree-leaf" cx={cx} cy={cy} r={17 * s} />
      <circle className="tree-shine" cx={cx - 5 * s} cy={cy - 6 * s} r={8 * s} />
    </g>
  );
}

// Lamp: post with a glowing head and a pool of light on the ground.
export function Lamp({ x, y }) {
  const [hx, hy] = p(x, y, 2.05);
  return (
    <g className="lamp">
      <g transform={flat(x, y)}><circle className="lamp-pool" cx="0" cy="0" r="0.9" /></g>
      <Box x={x - 0.05} y={y - 0.05} w={0.1} d={0.1} h={2} tone="pole" />
      <circle className="lamp-glow" cx={hx} cy={hy} r="13" />
      <circle className="lamp-head" cx={hx} cy={hy} r="4" />
    </g>
  );
}

// Shelter: platform canopy on two posts.
export function Shelter({ x, y }) {
  return (
    <g className="shelter">
      <Box x={x + 0.2} y={y + 0.15} z={0.25} w={0.08} d={0.08} h={1.05} tone="pole" />
      <Box x={x + 2.6} y={y + 0.15} z={0.25} w={0.08} d={0.08} h={1.05} tone="pole" />
      <Box x={x} y={y} z={1.3} w={3} d={0.6} h={0.08} tone="glass" />
    </g>
  );
}

// Person: a waiting passenger (body + head), gently swaying.
export function Person({ x, y, tone = 'a', delay = '0s' }) {
  const [hx, hy] = p(x + 0.08, y + 0.08, 0.86);
  return (
    <g className="person" style={{ animationDelay: delay }}>
      <Box x={x} y={y} z={0.25} w={0.16} d={0.16} h={0.5} tone={`coat-${tone}`} />
      <circle className="person-head" cx={hx} cy={hy} r="3.6" />
    </g>
  );
}

// TrafficLight: pole with red / amber / green lamps cycling.
export function TrafficLight({ x, y }) {
  return (
    <g className="tlight">
      <Box x={x} y={y} w={0.1} d={0.1} h={1.6} tone="pole" />
      <Box x={x - 0.08} y={y - 0.04} z={1.6} w={0.26} d={0.18} h={0.62} tone="signal" />
      <g transform={front(x + 0.18, y - 0.04, 1.6)}>
        {[['tl-r', 0.5], ['tl-a', 0.31], ['tl-g', 0.12]].map(([c, v]) => <circle key={c} className={`tl ${c}`} cx="0.09" cy={v} r="0.065" />)}
      </g>
    </g>
  );
}
