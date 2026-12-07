import { useState } from 'react';
import { MOMENTUM_NOTE } from '../../ui/commentary.js';

const W = 600;
const H = 150;
const MID = H / 2;
const PAD_TOP = 14; // room for goal markers
const GAP = 2;

/** Bar with a 4px rounded end away from the centre line. */
function barPath(x, w, h, up) {
  if (h <= 0) return '';
  const r = Math.min(4, h, w / 2);
  if (up) {
    const y = MID - h;
    return `M${x},${MID} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${MID} Z`;
  }
  const y = MID + h;
  return `M${x},${MID} V${y - r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y - r} V${MID} Z`;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function describe(b, side) {
  const shots = b[`${side}Shots`];
  const goals = b[`${side}Goals`];
  const bits = [plural(shots, 'shot', 'shots')];
  if (goals) bits.push(plural(goals, 'goal', 'goals'));
  return bits.join(', ');
}

/**
 * Momentum: attacking pressure per 5 minutes. Home bars rise above the line,
 * away bars hang below it; a dot marks a goal in that block.
 */
export default function Momentum({ blocks, home, away, kits, nowMinute }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(4, ...blocks.map((b) => Math.max(b.home, b.away)));
  const span = MID - PAD_TOP;
  const step = W / blocks.length;
  const bw = step - GAP;
  const scale = (v) => (v / max) * span;
  const halfIdx = blocks.findIndex((b) => b.from === 45);
  const hb = hover != null ? blocks[hover] : null;
  const hName = home.short || home.name;
  const aName = away.short || away.name;

  return (
    <section className="mc-section" aria-labelledby="mc-momentum">
      <div className="mc-h-row">
        <h3 id="mc-momentum" className="mc-h">Momentum</h3>
        <span className="mc-legend">
          <i style={{ background: kits.home }} /> {hName}
          <i style={{ background: kits.away }} /> {aName}
        </span>
      </div>
      <div className="mc-momentum">
        <p className="mc-momentum-readout" aria-live="polite">
          {hb
            ? `${hb.from}–${hb.to}': ${hName} ${describe(hb, 'home')} · ${aName} ${describe(hb, 'away')}`
            : 'Hover or tap a bar for the shots in that 5 minutes.'}
        </p>
        <svg viewBox={`0 0 ${W} ${H + 18}`} className="mc-momentum-svg" role="img"
          aria-label={`Attacking pressure by 5 minutes. ${hName} above the line, ${aName} below.`}
          onMouseLeave={() => setHover(null)}>
          {halfIdx > 0 && (
            <line x1={halfIdx * step - GAP / 2} x2={halfIdx * step - GAP / 2} y1={4} y2={H - 4}
              className="mc-momentum-ht" />
          )}
          {nowMinute != null && nowMinute < blocks.length * 5 && (
            <line x1={(nowMinute / 5) * step} x2={(nowMinute / 5) * step} y1={4} y2={H - 4} className="mc-momentum-now" />
          )}
          {blocks.map((b, i) => {
            const x = i * step + GAP / 2;
            const hh = scale(b.home);
            const ah = scale(b.away);
            const dim = hover != null && hover !== i;
            return (
              <g key={b.from} opacity={dim ? 0.45 : 1}>
                <path d={barPath(x, bw, hh, true)} fill={kits.home} />
                <path d={barPath(x, bw, ah, false)} fill={kits.away} />
                {b.homeGoals > 0 && <circle cx={x + bw / 2} cy={MID - hh - 7} r={4} className="mc-momentum-goal" />}
                {b.awayGoals > 0 && <circle cx={x + bw / 2} cy={MID + ah + 7} r={4} className="mc-momentum-goal" />}
                <rect x={i * step} y={0} width={step} height={H} fill="transparent"
                  onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
              </g>
            );
          })}
          <line x1={0} x2={W} y1={MID} y2={MID} className="mc-momentum-axis" />
          {[0, 45, 90, ...(blocks.length > 18 ? [120] : [])].map((m) => (
            <text key={m} x={Math.min(W - 2, Math.max(2, (m / 5) * step))} y={H + 14}
              textAnchor={m === 0 ? 'start' : m === blocks.length * 5 ? 'end' : 'middle'} className="mc-momentum-tick">
              {m === 45 ? 'HT' : `${m}'`}
            </text>
          ))}
        </svg>
        <p className="mc-note">{MOMENTUM_NOTE} A dot marks a goal.</p>
        <table className="sr-only">
          <caption>Shots and goals per 5 minutes</caption>
          <thead><tr><th>Minutes</th><th>{hName}</th><th>{aName}</th></tr></thead>
          <tbody>
            {blocks.filter((b) => b.homeShots || b.awayShots).map((b) => (
              <tr key={b.from}><td>{b.from}–{b.to}</td><td>{describe(b, 'home')}</td><td>{describe(b, 'away')}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
