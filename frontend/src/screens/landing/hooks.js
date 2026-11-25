// hooks.js: small motion helpers for the home page. Both respect the user's
// "reduce motion" setting: content is then shown at once, without animation.

import { useEffect, useRef, useState } from 'react';

export const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// useInView: true once the element has scrolled into view (stays true).
export function useInView(threshold = 0.25) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !ref.current) return undefined;
    if (reducedMotion() || !('IntersectionObserver' in globalThis)) { setSeen(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen, threshold]);
  return [ref, seen];
}

// useReveal: adds "is-in" to every .reveal element inside `root` as it
// scrolls into view, so sections fade and slide up once.
export function useReveal(rootRef) {
  useEffect(() => {
    const items = [...(rootRef.current?.querySelectorAll('.reveal') ?? [])];
    if (reducedMotion() || !('IntersectionObserver' in globalThis)) { items.forEach((el) => el.classList.add('is-in')); return undefined; }
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
    }), { threshold: 0.15 });
    items.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [rootRef]);
}

// useCountUp: counts from 0 to `to` over ~1.2 s once `start` is true.
export function useCountUp(to, start) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!start) return undefined;
    if (reducedMotion()) { setN(to); return undefined; }
    let raf;
    const t0 = performance.now();
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / 1200);
      setN(Math.round(to * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, start]);
  return n;
}
