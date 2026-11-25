// DepotArt.jsx: the animated isometric bus depot in the hero. Pure SVG + CSS:
// buses drive along two roads, platforms pulse, data cubes float, the tower
// stands for the control room. Hovering a part shows what it is; the whole
// scene tilts slightly with the mouse (off when reduced motion is asked for).

import { useRef, useState } from 'react';
import { boxFaces, p, pts, step } from './iso.js';

// Box: one shaded isometric box; `tone` picks the colour family.
function Box({ x, y, z = 0, w, d, h, tone = 'steel', className = '' }) {
  const f = boxFaces(x, y, z, w, d, h);
  return (
    <g className={`iso-box tone-${tone} ${className}`}>
      <polygon className="f-left" points={f.left} />
      <polygon className="f-right" points={f.right} />
      <polygon className="f-top" points={f.top} />
    </g>
  );
}

// Bus: a bus body with a window strip, driving `units` along its road.
function Bus({ x, y, units, delay, reverse, tone }) {
  const { dx, dy } = step(units * (reverse ? -1 : 1));
  const [wx1, wy1] = p(x + 0.15, y + 0.8, 0.75);
  const [wx2, wy2] = p(x + 1.75, y + 0.8, 0.75);
  return (
    <g className="iso-bus" style={{ '--dx': `${dx}px`, '--dy': `${dy}px`, animationDelay: delay }}>
      <Box x={x} y={y} z={0.12} w={1.9} d={0.8} h={0.85} tone={tone} />
      <line x1={wx1} y1={wy1} x2={wx2} y2={wy2} className="bus-window" />
    </g>
  );
}

const PARTS = {
  tower: 'Control room: approves rescheduling, watches every trip live',
  p1: 'Platform P1: held 15 min before each departure (D4)',
  p2: 'Platform P2: graph colouring moves clashing trips here',
  p3: 'Platform P3: free platform kept for re-allocation',
  road: 'Route R1 Hubballi - Dharwad: buses check in at every stop',
};

// DepotArt: the SVG scene plus the hover label.
export default function DepotArt() {
  const ref = useRef(null);
  const [label, setLabel] = useState(null);
  const tilt = (e) => {
    const r = ref.current.getBoundingClientRect();
    ref.current.style.setProperty('--mx', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    ref.current.style.setProperty('--my', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  };
  const hover = (key) => ({ onMouseEnter: () => setLabel(PARTS[key]), onMouseLeave: () => setLabel(null), onFocus: () => setLabel(PARTS[key]), onBlur: () => setLabel(null), tabIndex: 0, 'aria-label': PARTS[key] });

  return (
    <div className="depot" ref={ref} onPointerMove={tilt} onPointerLeave={() => { ref.current.style.setProperty('--mx', 0); ref.current.style.setProperty('--my', 0); }}>
      <svg viewBox="0 0 840 560" role="img" aria-label="Isometric bus depot with moving buses, three platforms and a control-room tower">
        <g className="depot-scene">
          <Box x={0} y={0} z={-0.5} w={15} d={11} h={0.5} tone="ground" />
          <polygon className="iso-road" points={pts([0, 3, 0.01], [15, 3, 0.01], [15, 4.2, 0.01], [0, 4.2, 0.01])} {...hover('road')} />
          <polygon className="iso-road" points={pts([0, 7.6, 0.01], [15, 7.6, 0.01], [15, 8.8, 0.01], [0, 8.8, 0.01])} />
          <polyline className="iso-lane" points={pts([0, 3.6, 0.02], [15, 3.6, 0.02])} />
          <polyline className="iso-lane" points={pts([0, 8.2, 0.02], [15, 8.2, 0.02])} />
          <g {...hover('tower')} className="hot"><Box x={11.2} y={0.4} w={2.4} d={2.2} h={5.2} tone="tower" />
            {[1, 2, 3, 4].map((k) => <polyline key={k} className="tower-stripe" points={pts([13.6, 0.7, k * 1.1], [13.6, 2.3, k * 1.1])} />)}
          </g>
          <Box x={1} y={0.6} w={2.2} d={1.6} h={1.4} tone="steel" />
          <Box x={4.2} y={0.8} w={1.4} d={1.2} h={2.3} tone="steel" />
          <Bus x={-1} y={3.2} units={16} delay="0s" tone="bus" />
          <Bus x={-1} y={3.2} units={16} delay="-4.5s" tone="bus-alt" />
          {[['p1', 1.5], ['p2', 5.5], ['p3', 9.5]].map(([key, x], i) => (
            <g key={key} {...hover(key)} className="hot"><Box x={x} y={5} w={3} d={1.6} h={0.25} tone="platform" className={`pulse d${i}`} />
              <text x={p(x + 1.5, 5.8, 0.4)[0]} y={p(x + 1.5, 5.8, 0.4)[1]} className="iso-label">{key.toUpperCase()}</text></g>
          ))}
          {[[3, 5.6, 1.6], [7, 5.4, 2.1], [11, 5.6, 1.4]].map(([x, y, z], i) => <Box key={i} x={x} y={y} z={z} w={0.45} d={0.45} h={0.45} tone="cube" className={`float d${i}`} />)}
          <Bus x={15} y={7.8} units={17} delay="-2s" reverse tone="bus" />
          <Box x={6} y={9.4} w={3.4} d={1} h={0.9} tone="steel" />
        </g>
      </svg>
      <p className={`depot-tip ${label ? 'is-on' : ''}`} aria-live="polite">{label ?? 'Point at or tap a part of the depot'}</p>
    </div>
  );
}
