// Landing.jsx: the public home page shown before login (decision D26).
// Dark, big-type hero with the animated depot, then: the problems the system
// solves, a live departure board (real API), the breakdown story as a live
// log, the four engines, numbers, and one card per role to log in.
// onLogin(email?) opens the login form, optionally pre-filled.

import { useEffect, useRef } from 'react';
import { Bus, Arrow } from '../../components/icons/index.jsx';
import DepotArt from './DepotArt.jsx';
import LiveBoard from './LiveBoard.jsx';
import BreakdownFeed from './BreakdownFeed.jsx';
import { EngineCards, StatsStrip } from './Engines.jsx';
import { reducedMotion, useReveal } from './hooks.js';
import './landing.css';
import './landing-parts.css';

const PROBLEMS = [
  ['01', 'A bus breaks down', 'Its later trips need another bus that is free on time, without touching anything else.'],
  ['02', 'One delay spreads', 'A late bus makes its next trips late; only those trips should move, and only as far as needed.'],
  ['03', 'Two people, one seat', 'Online and on-spot tickets are sold at the same moment; exactly one of them may win.'],
  ['04', 'Platforms clash', 'Two departures within 15 minutes cannot share a platform; one must move to a free one.'],
];
const ROLES = [
  ['Passenger', 'Search, pick a seat on the bus map, follow your bus live.', 'anil@example.com'],
  ['Conductor', 'Check in at stops, sell on-spot tickets, report problems, even offline.', 'conductor1@bus.local'],
  ['Control room', 'Live dashboard, approve rescheduling, manage the timetable.', 'operator@bus.local'],
];

// useCursor: follows the mouse over the whole page. Sets --cx / --cy (pixels,
// for the spotlight) and --mx / --my (-0.5 .. 0.5 from the centre, for the
// depot tilt and parallax) on the page root, once per animation frame.
function useCursor(root) {
  useEffect(() => {
    const el = root.current;
    if (!el || reducedMotion()) return undefined;
    let raf = 0;
    let last = null;
    const apply = () => {
      raf = 0;
      el.style.setProperty('--cx', `${last.clientX}px`);
      el.style.setProperty('--cy', `${last.clientY}px`);
      el.style.setProperty('--mx', (last.clientX / innerWidth - 0.5).toFixed(3));
      el.style.setProperty('--my', (last.clientY / innerHeight - 0.5).toFixed(3));
    };
    const move = (e) => { last = e; if (!raf) raf = requestAnimationFrame(apply); };
    const leave = () => { el.style.setProperty('--cx', '-999px'); el.style.setProperty('--mx', 0); el.style.setProperty('--my', 0); };
    window.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerleave', leave);
    return () => { window.removeEventListener('pointermove', move); document.removeEventListener('pointerleave', leave); cancelAnimationFrame(raf); };
  }, [root]);
}

// Landing: the whole page.
export default function Landing({ onLogin }) {
  const root = useRef(null);
  useReveal(root);
  useCursor(root);
  return (
    <div className="lp" ref={root}>
      <div className="lp-spot" aria-hidden="true" />
      <header className="lp-nav">
        <a className="lp-logo" href="#top"><span className="lp-mark"><Bus size={20} /></span><span>Bus<b>Timetable</b></span></a>
        <nav aria-label="Sections"><a href="#problem">Problem</a><a href="#live">Live board</a><a href="#how">How it works</a><a href="#engines">Engines</a></nav>
        <button type="button" className="pill pill-white" onClick={() => onLogin()}>Log in</button>
      </header>

      <section className="hero" id="top">
        <p className="eyebrow eyebrow-dot">Team 03 · KLE Tech · constraint-based scheduling</p>
        <p className="hero-lead">Breakdowns happen. Delays happen.</p>
        <h1 className="hero-title">Keep every bus<br />on time.</h1>
        <p className="hero-sub">
          A timetable that repairs itself. Conductors report from the road, the control room approves,
          and the scheduler moves only the trips that must move. Passengers see it in <span className="mono hl">39 ms</span>.
        </p>
        <div className="hero-cta">
          <a className="pill pill-white" href="#live">Find a bus <Arrow size={18} /></a>
          <a className="pill pill-ghost" href="#how">See it work ↓</a>
        </div>
        <DepotArt />
        <p className="ticker mono"><span>Runs on</span> React · Node.js · PostgreSQL · WebSocket · 4 engines · 177 tests</p>
      </section>

      <section className="lp-sec" id="problem">
        <p className="eyebrow reveal">01 · The problem</p>
        <h2 className="sec-title reveal">Four things go wrong every day.</h2>
        <div className="problems">
          {PROBLEMS.map(([n, t, d]) => <article key={n} className="problem reveal"><span className="problem-n mono">{n}</span><h3>{t}</h3><p>{d}</p></article>)}
        </div>
      </section>

      <section className="lp-sec" id="live">
        <p className="eyebrow reveal">02 · Try it now</p>
        <h2 className="sec-title reveal">Live departures.</h2>
        <div className="reveal"><LiveBoard onBook={() => onLogin('anil@example.com')} /></div>
      </section>

      <section className="lp-sec split-sec" id="how">
        <div>
          <p className="eyebrow reveal">03 · How it works</p>
          <h2 className="sec-title reveal">From breakdown to new bus in one click.</h2>
          <ol className="steps">
            <li className="reveal"><b>Report.</b> The conductor taps "Bus breakdown" on the phone.</li>
            <li className="reveal"><b>Approve.</b> The control room sees a red alert and approves.</li>
            <li className="reveal"><b>Repair.</b> The engines pick a bus, lock it, save it, and tell every passenger.</li>
          </ol>
        </div>
        <div className="reveal"><BreakdownFeed /></div>
      </section>

      <section className="lp-sec" id="engines">
        <p className="eyebrow reveal">04 · Under the hood</p>
        <h2 className="sec-title reveal">Four engines, one owner each.</h2>
        <EngineCards />
        <StatsStrip />
      </section>

      <section className="lp-sec" id="roles">
        <p className="eyebrow reveal">05 · Get in</p>
        <h2 className="sec-title reveal">Pick your role.</h2>
        <div className="roles">
          {ROLES.map(([role, text, email]) => (
            <button type="button" key={role} className="role reveal" onClick={() => onLogin(email)}>
              <span className="role-name">{role}</span><span className="role-text">{text}</span>
              <span className="role-go mono">Log in as {role.toLowerCase()} <Arrow size={16} /></span>
            </button>
          ))}
        </div>
      </section>

      <footer className="lp-foot"><span>Constraint Based Bus Timetable Scheduling · Team 03 · KLE Technological University</span><span className="mono">Sample trips run on 20 Nov 2026</span></footer>
    </div>
  );
}
