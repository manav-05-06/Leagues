import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Play, Pause, Radio, RotateCcw } from 'lucide-react';
import Pitch from '../analytics/pitch/Pitch';
import { buildLiveFeed, phaseOf, momentum, scoreAt, liveStats, attackingX } from '../../ui/liveFeed.js';
import { featuredKits } from '../../ui/kitColors.js';
import { formatKickoff } from '../../api';
import ErrorBoundary from '../ErrorBoundary.jsx';
import './LiveMatch.css';

// Three.js is big: load it only when someone opens the 3D view.
const Pitch3D = lazy(() => import('./Pitch3D'));

const FOLLOW_STEP_MS = 1600; // pace when new live events arrive together
const REPLAY_STEP_MS = 1300;
const SHOT_FLIGHT_DELAY_MS = 450;

// Display frame (0-100, home attacks right) to Pitch.jsx SVG units.
const sx = (p) => p.x * 1.05;
const sy = (p) => (100 - p.y) * 0.68;

const KIND_TAG = {
  goal: 'GOAL', shot: 'SHOT', corner: 'CRN', foul: 'FK', offside: 'OFF',
  yellow: 'YC', red: 'RC', sub: 'SUB', kickoff: 'KO', break: 'BRK', info: '',
};

/**
 * Live animated match view for any match: follows live play from ESPN's
 * commentary feed, replays finished matches, waits for upcoming ones.
 */
export default function LiveMatchView({ summary, kickoff }) {
  const feed = useMemo(() => buildLiveFeed(summary), [summary]);
  const stats = useMemo(() => liveStats(summary), [summary]);
  const kits = useMemo(() => featuredKits(feed.home, feed.away), [feed.home, feed.away]);
  const { events } = feed;
  const last = events.length - 1;
  const isLive = feed.status === 'live';

  // mode: 'follow' tracks the newest event, 'replay' steps through, 'paused' holds.
  const [mode, setMode] = useState(isLive ? 'follow' : 'paused');
  const [index, setIndex] = useState(last);
  const [speed, setSpeed] = useState(1);
  const [momentumView, setMomentumView] = useState('chart');

  // These adjustments happen while rendering (React's advice), not in effects,
  // so the screen never shows a frame with the stale value first.
  // First data load: start at the newest event.
  // Far behind (tab was asleep): skip to the last few events.
  if (index === -1 && last >= 0) setIndex(last);
  else if (mode === 'follow' && index < last && last - index > 5) setIndex(last - 3);
  // The match going live while the view is open: follow it if we were at the end.
  const [wasLive, setWasLive] = useState(isLive);
  if (isLive !== wasLive) {
    setWasLive(isLive);
    if (isLive && mode === 'paused' && index >= last) setMode('follow');
  }
  // A replay that reached the end goes back to following (or pauses if finished).
  if (mode === 'replay' && index >= last) setMode(isLive ? 'follow' : 'paused');

  // Step forward one event at a time.
  useEffect(() => {
    if (mode === 'paused' || index >= last) return undefined;
    const wait = mode === 'replay' ? REPLAY_STEP_MS / speed : FOLLOW_STEP_MS;
    const t = setTimeout(() => setIndex((i) => Math.min(i + 1, last)), wait);
    return () => clearTimeout(t);
  }, [mode, index, last, speed]);

  const shown = Math.max(-1, Math.min(index, last));
  const current = shown >= 0 ? events[shown] : null;

  // Ball rests where the latest positioned event was.
  const anchor = useMemo(() => {
    for (let i = shown; i >= 0; i -= 1) if (events[i].pos) return events[i];
    return null;
  }, [events, shown]);

  // Shots: ball starts at the shooter, then flies to where the shot ended.
  // Which shot's ball has finished flying; a new shot starts unflown.
  const [flownKey, setFlownKey] = useState(null);
  const flightKey = current?.end ? current.id : null;
  const flown = flightKey != null && flownKey === flightKey;
  useEffect(() => {
    if (!flightKey) return undefined;
    const t = setTimeout(() => setFlownKey(flightKey), SHOT_FLIGHT_DELAY_MS);
    return () => clearTimeout(t);
  }, [flightKey]);

  const ball = anchor
    ? (flown && anchor === current && current.end ? current.end : anchor.pos)
    : { x: 50, y: 50 };

  const phase = phaseOf(current);
  const team = (side) => (side === 'home' ? feed.home : side === 'away' ? feed.away : null);
  const colour = (side) => (side === 'home' ? kits.home : side === 'away' ? kits.away : 'var(--surface-2)');
  const phaseTeam = team(phase.side);
  const score = mode === 'follow' || shown === last
    ? { home: feed.home.score ?? scoreAt(events, last).home, away: feed.away.score ?? scoreAt(events, last).away }
    : scoreAt(events, shown);

  const buckets = useMemo(() => momentum(events, shown), [events, shown]);
  const trail = useMemo(
    () => events.slice(Math.max(0, shown - 6), shown).filter((e) => e.pos && e.kind !== 'kickoff' && e.kind !== 'break'),
    [events, shown],
  );
  const recent = useMemo(() => events.slice(0, shown + 1).reverse().slice(0, 8), [events, shown]);
  const goalMarks = useMemo(
    () => events.map((e, i) => (e.kind === 'goal' ? { i, side: e.side } : null)).filter(Boolean),
    [events],
  );

  if (feed.status === 'upcoming' || feed.status === 'postponed' || (last < 0 && !isLive)) {
    return (
      <div className="lm">
        <Pitch className="lm-pitch">
          <circle cx="52.5" cy="34" r="1.1" className="lm-ball" />
        </Pitch>
        <p className="lm-wait">
          {feed.status === 'postponed'
            ? 'This match was postponed.'
            : <>Kick-off {kickoff ? formatKickoff(kickoff) : 'soon'}. This view goes live when the match starts.</>}
        </p>
      </div>
    );
  }

  // Attacking third of the team on the ball, for the zone highlight.
  const zoneSide = ['attack', 'shot', 'goal'].includes(phase.tone) ? phase.side : null;
  const zoneDanger = zoneSide && current?.pos && attackingX(current.pos, zoneSide) >= 83;

  return (
    <div className="lm lm-wide">
      {/* Laptops: pitch and controls left, momentum, stats and feed right. Phones: one column. */}
      <div className="lm-col-main">
      <div className={`lm-banner tone-${phase.tone}`} style={{ '--team': colour(phase.side) }} aria-live="polite">
        <span className="lm-banner-min">{current?.clock || ''}</span>
        {phaseTeam && <span className="lm-banner-team">{phaseTeam.short || phaseTeam.name}</span>}
        <span className="lm-banner-label">{phase.label}</span>
        {isLive && mode === 'follow' && (
          <span className="lm-live-tag"><Radio size={12} aria-hidden="true" /> Live</span>
        )}
      </div>

      <div className="lm-score" aria-label={`${feed.home.name} ${score.home}, ${feed.away.name} ${score.away}`}>
        <span className="lm-chip" style={{ background: kits.home }}>{feed.home.short}</span>
        <span className="lm-score-num">{score.home}<span className="lm-score-sep">-</span>{score.away}</span>
        <span className="lm-chip" style={{ background: kits.away }}>{feed.away.short}</span>
      </div>

      <div className="lm-pitch-wrap">
        <Pitch className="lm-pitch">
          {zoneSide && (
            <rect
              key={`${zoneSide}-${zoneDanger}`}
              className="lm-zone"
              x={zoneSide === 'home' ? (zoneDanger ? 88.25 : 70) : 0}
              y={zoneDanger ? 13.84 : 0}
              width={zoneDanger ? 16.75 : 35}
              height={zoneDanger ? 40.32 : 68}
              fill={colour(zoneSide)}
            />
          )}
          {feed.hasPositions && trail.map((e, i) => (
            <circle
              key={e.id}
              cx={sx(e.pos)}
              cy={sy(e.pos)}
              r="0.9"
              fill={colour(e.possession || e.side)}
              opacity={0.25 + (i / Math.max(1, trail.length)) * 0.45}
            />
          ))}
          {feed.hasPositions && current?.pos && current.end && (
            <line
              key={`shot-${current.id}`}
              className={`lm-shot ${current.kind === 'goal' ? 'is-goal' : ''}`}
              x1={sx(current.pos)} y1={sy(current.pos)}
              x2={sx(current.end)} y2={sy(current.end)}
              pathLength="1"
            />
          )}
          {feed.hasPositions && (
            <g className="lm-ball-g" style={{ transform: `translate(${sx(ball)}px, ${sy(ball)}px)` }}>
              <circle r="2.6" className="lm-ball-halo" fill={colour(phase.side)} key={current?.id} />
              <circle r="1.1" className="lm-ball" />
            </g>
          )}
        </Pitch>
        {current?.kind === 'goal' && <div key={current.id} className="lm-goal-flash" aria-hidden="true">GOAL</div>}
        {!feed.hasPositions && (
          <p className="lm-note">Pitch positions aren&apos;t published for this competition. Events and stats still update.</p>
        )}
      </div>

      {current?.texts?.length > 0 && <p className="lm-commentary">{current.texts.join(' ')}</p>}

      <div className="lm-controls">
        {mode === 'replay' ? (
          <button type="button" className="lm-btn" onClick={() => setMode('paused')}>
            <Pause size={14} aria-hidden="true" /> Pause
          </button>
        ) : (
          <button
            type="button"
            className="lm-btn"
            onClick={() => { if (shown >= last) setIndex(0); setMode('replay'); }}
          >
            {shown >= last ? <RotateCcw size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
            {shown >= last ? 'Replay match' : 'Play'}
          </button>
        )}
        {mode === 'replay' && (
          <button type="button" className="lm-btn" onClick={() => setSpeed((s) => (s >= 4 ? 1 : s * 2))} aria-label="Replay speed">
            {speed}×
          </button>
        )}
        {isLive && mode !== 'follow' && (
          <button type="button" className="lm-btn is-live" onClick={() => { setIndex(last); setMode('follow'); }}>
            <Radio size={14} aria-hidden="true" /> Back to live
          </button>
        )}
        <div className="lm-scrub">
          <input
            type="range"
            min="0"
            max={Math.max(0, last)}
            value={Math.max(0, shown)}
            onChange={(e) => { setMode('paused'); setIndex(Number(e.target.value)); }}
            aria-label="Match events"
            aria-valuetext={current ? `${current.clock} ${phase.label}` : undefined}
          />
          <div className="lm-scrub-marks" aria-hidden="true">
            {goalMarks.map((g) => (
              <span key={g.i} style={{ left: `${(g.i / Math.max(1, last)) * 100}%`, background: colour(g.side) }} />
            ))}
          </div>
        </div>
      </div>

      </div>

      <div className="lm-col-side">
      <section className="lm-section" aria-label="Attacking momentum">
        <div className="lm-h-row">
          <h3 className="lm-h">Momentum</h3>
          <div className="mc-seg" role="group" aria-label="Momentum view">
            <button type="button" aria-pressed={momentumView === 'chart'} onClick={() => setMomentumView('chart')}>Chart</button>
            <button type="button" aria-pressed={momentumView === '3d'} onClick={() => setMomentumView('3d')}>3D pitch</button>
          </div>
        </div>
        {momentumView === 'chart' ? (
          <Momentum buckets={buckets} homeColour={kits.home} awayColour={kits.away} />
        ) : (
          <ErrorBoundary variant="inline" label="the 3D view">
            <Suspense fallback={<p className="p3d-loading">Loading 3D view…</p>}>
              <Pitch3D
                events={events}
                shown={shown}
                buckets={buckets}
                kits={kits}
                home={feed.home}
                away={feed.away}
                currentMinute={current?.minute}
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </section>

      {stats.length > 0 && (
        <section className="lm-section" aria-label="Live stats">
          <h3 className="lm-h">Stats</h3>
          <div className="lm-stats">
            {stats.map((s) => {
              const total = s.home + s.away;
              const pct = total > 0 ? (s.home / total) * 100 : 50;
              return (
                <div key={s.key} className="lm-stat">
                  <span className="lm-stat-v">{s.home}{s.unit}</span>
                  <span className="lm-stat-l">{s.label}</span>
                  <span className="lm-stat-v">{s.away}{s.unit}</span>
                  <div className="lm-stat-bar">
                    <span style={{ width: `${pct}%`, background: kits.home }} />
                    <span style={{ width: `${100 - pct}%`, background: kits.away }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="lm-section" aria-label="Latest events">
        <h3 className="lm-h">Latest</h3>
        <ol className="lm-feed">
          {recent.map((e) => (
            <li key={e.id} className={`lm-feed-row kind-${e.kind}`}>
              <span className="lm-feed-min">{e.clock}</span>
              <span className="lm-feed-tag" style={{ '--team': colour(e.side) }}>{KIND_TAG[e.kind] || '·'}</span>
              <span className="lm-feed-text">{e.texts[0] || e.typeText}</span>
            </li>
          ))}
        </ol>
      </section>
      </div>
    </div>
  );
}

function Momentum({ buckets, homeColour, awayColour }) {
  const max = Math.max(4, ...buckets.map((b) => Math.max(b.home, b.away)));
  const w = 100 / buckets.length;
  return (
    <svg className="lm-momentum" viewBox="0 0 100 40" preserveAspectRatio="none" role="img"
      aria-label="Attacking pressure by 5-minute spell, home above the line, away below">
      {buckets.map((b, i) => (
        <g key={b.start}>
          {b.home > 0 && <rect x={i * w + 0.4} y={20 - (b.home / max) * 19} width={w - 0.8} height={(b.home / max) * 19} fill={homeColour} />}
          {b.away > 0 && <rect x={i * w + 0.4} y={20} width={w - 0.8} height={(b.away / max) * 19} fill={awayColour} />}
        </g>
      ))}
      <line x1="0" x2="100" y1="20" y2="20" className="lm-momentum-axis" />
      {buckets.length >= 9 && <line x1={(9 / buckets.length) * 100} x2={(9 / buckets.length) * 100} y1="0" y2="40" className="lm-momentum-ht" />}
    </svg>
  );
}
