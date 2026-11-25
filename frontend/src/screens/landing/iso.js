// iso.js: tiny isometric projection helpers for the home-page depot art.
// A point (x, y, z) in "grid units" becomes a screen point in the SVG;
// x runs down-right, y down-left, z straight up.

const S = 26;                      // pixels per grid unit
const C = Math.cos(Math.PI / 6);   // 30 degree isometric angle
export const ORIGIN = { x: 420, y: 70 };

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

// step: screen offset for moving `units` along the x axis (used to animate
// buses along a road with a plain CSS translate).
export function step(units) {
  return { dx: units * C * S, dy: units * 0.5 * S };
}
