// iso.js: tiny isometric projection helpers for the home-page depot art.
// A point (x, y, z) in "grid units" becomes a screen point in the SVG;
// x runs down-right, y down-left, z straight up.

const S = 26;                      // pixels per grid unit
const C = Math.cos(Math.PI / 6);   // 30 degree isometric angle
export const ORIGIN = { x: 420, y: 150 };

// p: screen point [sx, sy] for a grid point.
export function p(x, y, z = 0) {
  return [(x - y) * C * S + ORIGIN.x, (x + y) * 0.5 * S - z * S + ORIGIN.y];
}

// pts: SVG "points" attribute for a list of grid points.
export function pts(...list) {
  return list.map(([x, y, z]) => p(x, y, z).map((n) => n.toFixed(1)).join(',')).join(' ');
}

// boxFaces: the three visible faces of a box at (x, y, z) with size w x d x h:
// top, left (the side facing +y) and right (the side facing +x).
export function boxFaces(x, y, z, w, d, h) {
  const t = z + h;
  return {
    top: pts([x, y, t], [x + w, y, t], [x + w, y + d, t], [x, y + d, t]),
    left: pts([x, y + d, t], [x + w, y + d, t], [x + w, y + d, z], [x, y + d, z]),
    right: pts([x + w, y, t], [x + w, y + d, t], [x + w, y + d, z], [x + w, y, z]),
  };
}

// Face transforms: an SVG matrix that maps flat drawing units (u right,
// v up) onto one face of the isometric world, so windows, wheels and signs
// drawn as plain rects and circles land correctly on that face.
const fix = (n) => n.toFixed(3);
// side: the face that looks towards +y (u runs along x).
export function side(x, y, z) {
  const [e, f] = p(x, y, z);
  return `matrix(${fix(C * S)} ${fix(0.5 * S)} 0 ${-S} ${fix(e)} ${fix(f)})`;
}
// front: the face that looks towards +x (u runs along y).
export function front(x, y, z) {
  const [e, f] = p(x, y, z);
  return `matrix(${fix(-C * S)} ${fix(0.5 * S)} 0 ${-S} ${fix(e)} ${fix(f)})`;
}
// flat: the ground plane at height z (u along x, v along y).
export function flat(x, y, z = 0) {
  const [e, f] = p(x, y, z);
  return `matrix(${fix(C * S)} ${fix(0.5 * S)} ${fix(-C * S)} ${fix(0.5 * S)} ${fix(e)} ${fix(f)})`;
}

// step: screen offset for moving `units` along the x axis (used to animate
// buses along a road with a plain CSS translate).
export function step(units) {
  return { dx: units * C * S, dy: units * 0.5 * S };
}
