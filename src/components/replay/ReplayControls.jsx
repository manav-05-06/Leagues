import { Play, Pause, RotateCcw, RotateCw } from 'lucide-react';
import { matchClock, periodsOf } from '../../ui/replay.js';

const SPEEDS = [0.5, 1, 2, 4];

/** The timeline with its goals and shots, and play, skip and speed. */
export default function ReplayControls({ engine, state, meta, moments, sides }) {
  const { t, playing, waiting } = state;
  const end = engine.end;
  const half = periodsOf(meta)[1]?.start;
  const at = (s) => `${(s / end) * 100}%`;
  return (
    <div className="rp-controls">
      <div className="rp-time">
        <span className="rp-clock">{matchClock(meta, t)}</span>
        <div className="rp-track">
          <span className="rp-rail" aria-hidden="true"><span style={{ width: at(t) }} /></span>
          {half && <span className="rp-half" style={{ left: at(half) }} aria-hidden="true">HT</span>}
          {moments.filter((m) => m.type === 'shot').map((m) => <span key={m.t} className="rp-shot" style={{ left: at(m.t) }} aria-hidden="true" />)}
          <input
            type="range"
            min="0"
            max={end}
            step="1"
            value={Math.floor(t)}
            onChange={(e) => engine.seek(Number(e.target.value))}
            aria-label="Match time"
            aria-valuetext={matchClock(meta, t)}
          />
          {moments.filter((m) => m.type === 'goal').map((m) => (
            <button
              key={m.t}
              type="button"
              className="rp-goal"
              style={{ left: at(m.t), '--side': sides[m.side].ink }}
              onClick={() => engine.seek(m.t - 12)}
              title={`${m.minute} Goal, ${m.player || sides[m.side].name} (${m.score})`}
              aria-label={`Watch the ${m.minute} goal, ${m.player || sides[m.side].name}`}
            />
          ))}
        </div>
      </div>

      <div className="rp-buttons">
        <button type="button" className="rp-btn" onClick={() => engine.seek(t - 10)} aria-label="Back 10 seconds"><RotateCcw size={16} aria-hidden="true" />10</button>
        <button type="button" className="rp-play" onClick={() => engine.toggle()} aria-label={playing ? 'Pause' : 'Play'} aria-busy={waiting}>
          {playing ? <Pause size={22} fill="currentColor" aria-hidden="true" /> : <Play size={22} fill="currentColor" aria-hidden="true" />}
        </button>
        <button type="button" className="rp-btn" onClick={() => engine.seek(t + 10)} aria-label="Forward 10 seconds">10<RotateCw size={16} aria-hidden="true" /></button>
        <div className="rp-seg" role="group" aria-label="Speed">
          {SPEEDS.map((s) => <button key={s} type="button" aria-pressed={state.speed === s} onClick={() => engine.set('speed', s)}>{s}×</button>)}
        </div>
        <label className="rp-skip">
          <input type="checkbox" checked={state.skipBreaks} onChange={(e) => engine.set('skipBreaks', e.target.checked)} />
          Skip breaks in play
        </label>
      </div>
    </div>
  );
}
