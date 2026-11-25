// DepotArt.jsx: the animated isometric bus depot in the hero. Pure SVG + CSS.
// Drawn back to front in depth layers (dl-0 .. dl-5); each layer shifts a
// little with the cursor (--mx / --my set by the home page), so the scene
// has depth. Buses drive with wheels and lights, platforms pulse, people
// wait under shelters, lamps glow, a traffic light cycles, data pulses run
// from the platforms to the control tower. Hover / tap a part for a label.

import { useState } from 'react';
import { flat, p, pts, side } from './iso.js';
import { Box, Bus, Lamp, Person, Shelter, TrafficLight, Tree } from './DepotParts.jsx';
import './depot.css';

const PARTS = {
  tower: 'Control room: approves rescheduling and watches every trip live',
  p1: 'Platform P1: held 15 min before each departure (D4)',
  p2: 'Platform P2: graph colouring moves clashing trips here',
  p3: 'Platform P3: free platform kept for re-allocation',
  bus1: 'Bus KA-25-F-1001 · trip 1 · Hubballi CBT → Dharwad CBT',
  bus2: 'Spare bus KA-25-F-1004 · ready to replace a broken-down bus',
  bus3: 'Bus KA-25-F-1002 · trip 6 · Dharwad CBT → Hubballi CBT',
  people: 'Passengers waiting: their seats are booked online or on-spot',
  light: 'Every stop check-in is sent live to the control room',
};
const WINDOWS = [[0, 1, 1, 0], [1, 1, 0, 1], [1, 0, 1, 1], [0, 1, 1, 1], [1, 1, 1, 0], [1, 0, 0, 1]];

// DepotArt: the SVG scene plus the hover label.
export default function DepotArt() {
  const [label, setLabel] = useState(null);
  const hover = (key) => ({ onMouseEnter: () => setLabel(PARTS[key]), onMouseLeave: () => setLabel(null), onFocus: () => setLabel(PARTS[key]), onBlur: () => setLabel(null), tabIndex: 0, 'aria-label': PARTS[key] });

  return (
    <div className="depot">
      <svg viewBox="0 0 840 640" role="img" aria-label="Isometric bus depot: buses driving, passengers waiting at three platforms, a control-room tower">
        <g className="dl dl-0">
          {[[150, 38, 1], [520, 18, 0.8], [700, 70, 0.6]].map(([x, y, s], i) => (
            <g key={i} className="cloud" style={{ animationDelay: `${-i * 7}s` }}>
              <ellipse cx={x} cy={y} rx={46 * s} ry={14 * s} /><ellipse cx={x + 22 * s} cy={y - 9 * s} rx={26 * s} ry={13 * s} /><ellipse cx={x - 20 * s} cy={y - 5 * s} rx={20 * s} ry={10 * s} />
            </g>
          ))}
        </g>
        <g className="dl dl-1">
          <Box x={0} y={0} z={-0.5} w={15} d={11} h={0.5} tone="ground" />
          <polygon className="iso-road" points={pts([0, 3, 0.01], [15, 3, 0.01], [15, 4.2, 0.01], [0, 4.2, 0.01])} />
          <polygon className="iso-road" points={pts([0, 7.6, 0.01], [15, 7.6, 0.01], [15, 8.8, 0.01], [0, 8.8, 0.01])} />
          <polyline className="iso-lane" points={pts([0, 3.6, 0.02], [15, 3.6, 0.02])} />
          <polyline className="iso-lane" points={pts([0, 8.2, 0.02], [15, 8.2, 0.02])} />
          <g transform={flat(7, 3.05, 0.02)}>{[0.05, 0.3, 0.55, 0.8].map((v) => <rect key={v} className="zebra" x="0" y={v} width="0.9" height="0.14" />)}</g>
          {[1.5, 5.5, 9.5].map((x) => <polyline key={x} className="data-line" points={pts([x + 1.5, 5.6, 0.05], [x + 1.5, 4.4, 0.05], [12.4, 2.8, 0.05])} />)}
        </g>
        <g className="dl dl-2">
          <g className="hot" {...hover('tower')}>
            <Box x={11.2} y={0.4} w={2.4} d={2.2} h={5.2} tone="tower" />
            <g transform={side(11.2, 2.6, 0)}>
              {WINDOWS.map((row, r) => row.map((on, c) => <rect key={`${r}-${c}`} className={on ? 'win-on' : 'win-off'} x={0.3 + c * 0.5} y={0.6 + r * 0.62} width="0.3" height="0.36" />))}
              <rect className="tower-sign" x="0.25" y="4.45" width="1.9" height="0.55" rx="0.08" />
              <text className="tower-live" x="1.2" y="-4.58" transform="scale(1,-1)">LIVE</text>
            </g>
            <line className="antenna" x1={p(12.4, 1.5, 5.2)[0]} y1={p(12.4, 1.5, 5.2)[1]} x2={p(12.4, 1.5, 6.4)[0]} y2={p(12.4, 1.5, 6.4)[1]} />
            <circle className="beacon" cx={p(12.4, 1.5, 6.4)[0]} cy={p(12.4, 1.5, 6.4)[1]} r="4" />
          </g>
          <Box x={1} y={0.6} w={2.2} d={1.6} h={1.4} tone="steel" />
          <g transform={side(1, 2.2, 0)}>{[0.25, 0.85, 1.45].map((u) => <rect key={u} className="win-on" x={u} y="0.55" width="0.4" height="0.45" />)}</g>
          <Box x={4.2} y={0.8} w={1.4} d={1.2} h={2.3} tone="steel" />
          <g transform={side(4.2, 2, 0)}>{[0.5, 1.2, 1.8].map((v) => <rect key={v} className={v === 1.2 ? 'win-off' : 'win-on'} x="0.3" y={v} width="0.8" height="0.32" />)}</g>
          <Tree x={7.2} y={1.2} s={1.1} /><Tree x={8.6} y={0.9} s={0.9} />
          <Lamp x={3.6} y={2.7} /><Lamp x={10} y={2.7} />
        </g>
        <g className="dl dl-3">
          <Bus x={-1.5} y={3.2} units={17} delay="0s" tone="bus" hover={hover('bus1')} />
          <Bus x={-1.5} y={3.2} units={17} delay="-5.5s" tone="bus-alt" hover={hover('bus2')} />
        </g>
        <g className="dl dl-4">
          {[['p1', 1.5], ['p2', 5.5], ['p3', 9.5]].map(([key, x], i) => (
            <g key={key} {...hover(key)} className="hot"><Box x={x} y={5} w={3} d={1.6} h={0.25} tone="platform" className={`pulse d${i}`} />
              <text x={p(x + 2.3, 6.4, 0.3)[0]} y={p(x + 2.3, 6.4, 0.3)[1]} className="iso-label">{key.toUpperCase()}</text></g>
          ))}
          <g className="hot" {...hover('people')}>
            <Person x={2.2} y={5.3} tone="a" /><Person x={2.8} y={5.5} tone="b" delay="-1s" />
            <Person x={6.5} y={5.4} tone="c" delay="-.5s" /><Person x={10.6} y={5.3} tone="b" delay="-1.6s" /><Person x={11.1} y={5.6} tone="a" delay="-2.2s" />
          </g>
          {[1.5, 5.5, 9.5].map((x) => <Shelter key={x} x={x} y={5} />)}
          <g className="hot" {...hover('light')}><TrafficLight x={8.3} y={4.55} /></g>
          {[[3, 5.6, 2.4], [7, 5.4, 2.8], [11, 5.6, 2.2]].map(([x, y, z], i) => <Box key={i} x={x} y={y} z={z} w={0.4} d={0.4} h={0.4} tone="cube" className={`float d${i}`} />)}
          <Lamp x={4.6} y={7.2} /><Lamp x={12.2} y={7.2} />
          <Tree x={14.2} y={5.6} s={0.95} />
        </g>
        <g className="dl dl-5">
          <Bus x={15.5} y={7.85} units={18} delay="-3s" away tone="bus-red" hover={hover('bus3')} />
          <Box x={6} y={9.4} w={3.4} d={1} h={0.9} tone="steel" />
          <Tree x={1.6} y={9.6} s={1.15} /><Tree x={12.8} y={9.7} />
        </g>
      </svg>
      <p className={`depot-tip ${label ? 'is-on' : ''}`} aria-live="polite">{label ?? 'Point at a bus, the tower or a platform'}</p>
    </div>
  );
}
