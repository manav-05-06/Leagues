import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Maximize, Minimize } from 'lucide-react';
import { fetchReplayMatches, fetchReplayMeta, fetchReplayFrames } from '../../analyticsApi';
import { ReplayEngine } from '../../ui/replayEngine.js';
import { keyMoments, scoreAt, matchClock, lineHeight, speedAt, teamInk } from '../../ui/replay.js';
import Pitch2D from './Pitch2D.jsx';
import ReplayControls from './ReplayControls.jsx';
import SlowServiceNote from '../SlowServiceNote';
import './Replay.css';

const Pitch3D = lazy(() => import('./Pitch3D.jsx'));

const LAYERS = [
  ['shape', 'Team shape', 'The outline around each team’s outfield players.'],
  ['line', 'Back line', 'How high each defence is standing.'],
  ['press', 'Pressing', 'Players within 5 metres of the ball.'],
  ['space', 'Space', 'The ground each player is nearest to.'],
  ['centre', 'Centre', 'The middle of each team.'],
];
const CAMERAS = [['tv', 'TV'], ['top', 'Tactical'], ['goal', 'Behind goal'], ['follow', 'Follow']];

const short = (team) => team?.short_name || team?.name || '';

/**
 * A whole match played back from player tracking, flat or in 3D (?view=3d).
 * The data is SkillCorner's open sample; nobody gives live tracking away.
 */
export default function ReplayPage({ initialMatchId = null }) {
  const [picked, setPicked] = useState(initialMatchId);
  const list = useQuery({ queryKey: ['replayMatches'], queryFn: fetchReplayMatches, staleTime: Infinity, retry: 1 });
  const matches = list.data || [];
  const matchId = picked ?? matches[0]?.id ?? null;
  const meta = useQuery({ queryKey: ['replayMeta', matchId], queryFn: () => fetchReplayMeta(matchId), enabled: matchId != null, staleTime: Infinity, retry: 1 });
  const failed = list.isError ? list : meta.isError ? meta : null;

  return (
    <div className="rp">
      <header className="rp-head">
        <div>
          <h1 className="rp-title">Replay</h1>
          <p className="rp-sub">Every player&apos;s movement in a full match, in 2D or 3D. Live tracking isn&apos;t free to use, so these are sample A-League matches.</p>
        </div>
        {matches.length > 0 && (
          <label className="rp-pick">
            <span className="sr-only">Match</span>
            <select value={matchId ?? ''} onChange={(e) => setPicked(Number(e.target.value))}>
              {matches.map((m) => (
                <option key={m.id} value={m.id}>
                  {short(m.home_team)} v {short(m.away_team)}, {new Date(m.date_time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                </option>
              ))}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </label>
        )}
      </header>

      {failed ? (
        <div className="rp-empty">
          <p>The replay didn&apos;t load.</p>
          <button type="button" className="rp-btn" onClick={() => failed.refetch()}>Try again</button>
        </div>
      ) : list.isSuccess && !matches.length ? (
        <div className="rp-empty"><p>No replays to show right now.</p></div>
      ) : !meta.data ? (
        <div className="rp-empty" aria-busy="true">
          <div className="replay-spinner" />
          <p>Loading the match…</p>
          <SlowServiceNote />
        </div>
      ) : (
        <Player key={matchId} matchId={matchId} meta={meta.data} />
      )}
    </div>
  );
}

const canFill = typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);

function Player({ matchId, meta }) {
  const [engine] = useState(() => new ReplayEngine(meta, (n) => fetchReplayFrames(matchId, n)));
  const state = useSyncExternalStore(engine.subscribe, engine.snapshot, engine.snapshot);
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === '3d' ? '3d' : '2d';
  const [camera, setCamera] = useState('tv');
  const [layers, setLayers] = useState({ shape: true, line: false, press: true, space: false, centre: false });
  const [selectedId, setSelectedId] = useState(null);
  const [filled, setFilled] = useState(false);
  const stageRef = useRef(null);

  useEffect(() => {
    engine.start();
    return () => engine.stop();
  }, [engine]);

  // Space plays, arrows move 10 seconds, unless a control has the keys.
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, select, textarea, button, a, [role="dialog"]')) return;
      const act = { ' ': () => engine.toggle(), ArrowLeft: () => engine.seek(engine.t - 10), ArrowRight: () => engine.seek(engine.t + 10) }[e.key];
      if (!act) return;
      e.preventDefault();
      act();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine]);

  useEffect(() => {
    const onChange = () => setFilled(document.fullscreenElement === stageRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const moments = useMemo(() => keyMoments(meta), [meta]);
  const cast = useMemo(() => {
    const byId = new Map((meta.players || []).map((p) => [p.id, p]));
    return { byId, sideOf: (id) => (byId.get(id)?.team_id === meta.home_team.id ? 'home' : 'away') };
  }, [meta]);
  const sides = useMemo(() => Object.fromEntries([['home', meta.home_team], ['away', meta.away_team]]
    .map(([side, team]) => [side, { name: short(team), ink: teamInk(team), kit: team.jersey_color, code: team.acronym }])), [meta]);

  const setView = (v) => {
    const next = new URLSearchParams(params);
    if (v === '3d') next.set('view', '3d');
    else next.delete('view');
    setParams(next, { replace: true });
  };
  const select = (id) => {
    setSelectedId(id);
    // Nobody to follow: back to the main stand.
    if (id == null && camera === 'follow') setCamera('tv');
  };

  const score = scoreAt(moments, state.t);
  const sample = engine.sample();
  const period = engine.period();
  const label = `${view === '3d' ? '3D' : '2D'} pitch: ${sides.home.name} v ${sides.away.name}, ${matchClock(meta, state.t)}`;
  const shared = { engine, meta, cast, layers, selectedId, onSelect: select, label };

  return (
    <div className="rp-grid">
      <section ref={stageRef} className={`rp-main ${filled ? 'is-filled' : ''}`} aria-label="Match replay">
        <div className="rp-bar">
          <div className="rp-seg is-view" role="group" aria-label="Pitch view">
            <button type="button" aria-pressed={view === '2d'} onClick={() => setView('2d')}>2D</button>
            <button type="button" aria-pressed={view === '3d'} onClick={() => setView('3d')}>3D</button>
          </div>
          <p className="rp-score" aria-label={`${sides.home.name} ${score.home}, ${sides.away.name} ${score.away}`}>
            <i style={{ background: sides.home.kit }} /><abbr title={sides.home.name}>{sides.home.code}</abbr>
            <b>{score.home}–{score.away}</b>
            <abbr title={sides.away.name}>{sides.away.code}</abbr><i style={{ background: sides.away.kit }} />
          </p>
          {canFill && (
            <button
              type="button"
              className="rp-btn rp-fill"
              onClick={() => (filled ? document.exitFullscreen() : stageRef.current.requestFullscreen()).catch(() => {})}
              aria-label={filled ? 'Leave full screen' : 'Full screen'}
            >
              {filled ? <Minimize size={17} aria-hidden="true" /> : <Maximize size={17} aria-hidden="true" />}
            </button>
          )}
        </div>

        <div className={`rp-stage is-${view}`}>
          {view === '3d' ? (
            <Suspense fallback={<div className="rp-veil"><div className="replay-spinner" /></div>}>
              <Pitch3D {...shared} camera={camera} onCamera={setCamera} />
            </Suspense>
          ) : <Pitch2D {...shared} />}
          {state.failed ? (
            <div className="rp-veil">
              <p>This part of the match didn&apos;t load.</p>
              <button type="button" className="rp-btn" onClick={() => engine.retry()}>Try again</button>
            </div>
          ) : !sample || state.waiting ? (
            <div className="rp-veil"><div className="replay-spinner" /><span className="sr-only">Loading this part of the match</span></div>
          ) : !sample.tracked && <p className="rp-flag">Break in play: positions estimated</p>}
        </div>

        {view === '3d' && (
          <div className="rp-chips" role="group" aria-label="Camera">
            {CAMERAS.map(([key, name]) => (
              <button
                key={key}
                type="button"
                className="rp-chip"
                aria-pressed={camera === key}
                onClick={() => setCamera(key)}
              >
                {key === 'follow' ? (selectedId != null ? `Follow ${cast.byId.get(selectedId)?.name || 'player'}` : 'Follow the ball') : name}
              </button>
            ))}
            <span className="rp-hint">{camera === 'free' ? 'Your own angle: scroll or pinch to zoom' : 'Drag to look around'}</span>
          </div>
        )}

        <ReplayControls engine={engine} state={state} meta={meta} moments={moments} sides={sides} />

        <div className="rp-chips is-layers" role="group" aria-label="Show on the pitch">
          {LAYERS.map(([key, name, what]) => (
            <button key={key} type="button" className="rp-chip" aria-pressed={layers[key]} title={what} onClick={() => setLayers((l) => ({ ...l, [key]: !l[key] }))}>{name}</button>
          ))}
        </div>
      </section>

      <aside className="rp-side">
        <PlayerBox id={selectedId} cast={cast} sides={sides} engine={engine} t={state.t} onClose={() => select(null)} />
        <Moments moments={moments} sides={sides} t={state.t} onGo={(m) => { engine.seek(m.t - 12); engine.play(); }} />
        <Shape sample={sample} meta={meta} sides={sides} period={period} />
      </aside>

      <p className="rp-credit">
        Tracking data: <a href="https://github.com/SkillCorner/opendata" target="_blank" rel="noreferrer">SkillCorner Open Data</a> (MIT licence), A-League Men, 10 positions a second.
        Cameras lose the players during breaks; those positions are estimated.
      </p>
    </div>
  );
}

function PlayerBox({ id, cast, sides, engine, t, onClose }) {
  const p = id == null ? null : cast.byId.get(id);
  if (!p) {
    return (
      <section className="rp-box">
        <h2>Player</h2>
        <p className="rp-quiet">Tap a player on the pitch to name and follow them.</p>
      </section>
    );
  }
  const side = cast.sideOf(id);
  const speed = speedAt(engine.chunkOf, id, t);
  const on = engine.sample()?.players.some((q) => q.id === id);
  return (
    <section className="rp-box" style={{ '--side': sides[side].ink }}>
      <div className="rp-box-top">
        <h2>Player</h2>
        <button type="button" className="rp-link" onClick={onClose}>Stop following</button>
      </div>
      <p className="rp-who"><b>{p.number}</b>{p.name}</p>
      <p className="rp-quiet">{[sides[side].name, p.role].filter(Boolean).join(' · ')}</p>
      <dl className="rp-facts">
        <div><dt>Speed</dt><dd>{!on ? 'Off the pitch' : speed == null ? '–' : `${Math.round(speed)} km/h`}</dd></div>
        <div><dt>Goals</dt><dd>{p.goal || 0}</dd></div>
        <div><dt>Cards</dt><dd>{p.red_card ? 'Red' : p.yellow_card ? 'Yellow' : 'None'}</dd></div>
      </dl>
    </section>
  );
}

function Moments({ moments, sides, t, onGo }) {
  const [shots, setShots] = useState(false);
  const goals = moments.filter((m) => m.type === 'goal');
  const shown = shots ? moments : goals;
  const now = shown.filter((m) => m.t - 12 <= t).length - 1;
  return (
    <section className="rp-box">
      <div className="rp-box-top">
        <h2>Key moments</h2>
        <button type="button" className="rp-link" onClick={() => setShots(!shots)} aria-pressed={shots}>{shots ? 'Goals only' : `Add ${moments.length - goals.length} shots`}</button>
      </div>
      <ol className="rp-moments">
        {shown.map((m, i) => (
          <li key={m.t}>
            <button type="button" onClick={() => onGo(m)} aria-current={i === now ? 'true' : undefined} style={{ '--side': sides[m.side].ink }}>
              <span className="rp-min">{m.minute}</span>
              <span className="rp-what">
                {m.type === 'goal' ? m.player || `${sides[m.side].name} goal` : `Shot${m.player ? `, ${m.player}` : ''}`}
                {(m.type === 'shot' || m.player) && <small>{sides[m.side].name}</small>}
              </span>
              {m.type === 'goal' && <b>{m.score}</b>}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

const metres = (v) => (v == null ? '–' : `${Math.round(v)} m`);

function Shape({ sample, meta, sides, period }) {
  const of = (side) => sample?.shape?.[side];
  const rows = [
    ['Length', (s) => metres(of(s)?.length)],
    ['Width', (s) => metres(of(s)?.width)],
    ['Back line', (s) => metres(lineHeight(meta, s, period, of(s)?.defensive_line_x))],
    ['Pressing', (s) => of(s)?.pressing ?? '–'],
  ];
  return (
    <section className="rp-box">
      <h2>Team shape</h2>
      <table className="rp-shape">
        <thead>
          <tr>
            <th scope="col"><span className="sr-only">Measure</span></th>
            {['home', 'away'].map((s) => <th key={s} scope="col"><i style={{ background: sides[s].kit }} />{sides[s].code}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, get]) => <tr key={name}><th scope="row">{name}</th><td>{get('home')}</td><td>{get('away')}</td></tr>)}
        </tbody>
      </table>
      <p className="rp-quiet">Back line is measured from the team&apos;s own goal. Pressing counts players within 5 metres of the ball.</p>
    </section>
  );
}
