import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import ShareButton from '../ShareButton';
import { useAppStore } from '../../store';
import { trackFeature } from '../../track.js';
import { paths } from '../../routes.js';
import { beatShareText, canPick, outcomeLabel, scoreboard, standing } from '../../ui/beatModel.js';
import './BeatModel.css';

/** "Your pick" on a match card: home, draw or away, until kick-off. Tapping the same one again takes it back. */
export function PickButtons({ match, now }) {
  const picked = useAppStore((s) => s.picks[String(match.event_id)]);
  const togglePick = useAppStore((s) => s.togglePick);
  const open = canPick(match, now);
  // The choice made just now, so only that one is stamped on (not picks from an earlier visit).
  const [stamped, setStamped] = useState(null);
  if (!open && !picked) return null;

  const choose = (outcome) => {
    if (!picked) trackFeature('beat:pick');
    togglePick(match, outcome);
    setStamped(outcome);
  };
  return (
    <div className="bm-pick">
      <span className="bm-pick-label" id={`bm-${match.event_id}`}>
        Your pick
        {picked && <span className="bm-pick-note"> · {picked.pick === match.pick ? 'same as the model' : 'against the model'}</span>}
      </span>
      <div className="bm-buttons" role="group" aria-labelledby={`bm-${match.event_id}`}>
        {[['home', match.home.name], ['draw', 'Draw'], ['away', match.away.name]].map(([outcome, label]) => (
          <button
            key={outcome}
            type="button"
            aria-pressed={picked?.pick === outcome}
            className={picked?.pick === outcome && stamped === outcome ? 'is-stamped' : undefined}
            aria-label={outcome === 'draw' ? 'Draw' : `${label} win`}
            disabled={!open}
            onClick={() => choose(outcome)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Pick({ p, now }) {
  const right = (outcome) => (p.result ? (outcome === p.result ? 'is-right' : 'is-wrong') : undefined);
  const mark = (outcome) => (p.result ? (outcome === p.result ? ' ✓' : ' ✗') : '');
  const said = (outcome) => (outcome === p.result ? 'right' : 'wrong');
  return (
    <li>
      <Link to={paths.match({ id: p.id, home: p.home, away: p.away })} className="bm-match">
        {p.home} <strong>{p.result ? p.score : 'v'}</strong> {p.away}
      </Link>
      <span className="bm-said">
        {[['You', p.pick], ['Model', p.model]].map(([who, outcome]) => (
          <span key={who} className={right(outcome)}>
            {who}: {outcomeLabel(p, outcome)}
            <span aria-hidden="true">{mark(outcome)}</span>
            {p.result && <span className="sr-only">, {said(outcome)}</span>}
          </span>
        ))}
      </span>
      {!p.result && (
        <span className="bm-state">{p.off ? 'Called off or moved: doesn’t count' : Date.parse(p.kickoff) > now ? 'Not started' : 'Waiting for the result'}</span>
      )}
    </li>
  );
}

/** The score between the visitor and the model, and every pick they made. onStart: goes to the matches (none while there are none). */
export default function BeatModel({ picks, now, onStart }) {
  const { total, round, waiting, list } = useMemo(() => scoreboard(picks), [picks]);
  return (
    <section className="bm" aria-labelledby="bm-h">
      <div className="bm-head">
        <div>
          <h2 id="bm-h">Beat the model</h2>
          <p>
            {total.played > 0
              ? `${standing(total)} after ${total.played} ${total.played === 1 ? 'match' : 'matches'}.`
              : 'Think you know better? Pick results before kick-off. You get a point for each one you get right, and so does the model. No sign-up.'}
            {round && ` Latest round: you ${round.you}, model ${round.model}.`}
            {waiting > 0 && ` ${waiting} ${waiting === 1 ? 'pick' : 'picks'} waiting for a result.`}
          </p>
        </div>
        {total.played > 0 && (
          <div className="bm-score">
            <span className="sr-only">You {total.you}, model {total.model}</span>
            <span aria-hidden="true"><small>You</small>{total.you}</span>
            <span className="bm-dash" aria-hidden="true">–</span>
            <span aria-hidden="true"><small>Model</small>{total.model}</span>
          </div>
        )}
      </div>

      {list.length === 0 && onStart && (
        <button type="button" className="bm-start" onClick={onStart}>Start picking</button>
      )}
      {list.length > 0 && (
        <details className="bm-list">
          <summary>Your picks ({list.length})</summary>
          <ul>{list.slice(0, 50).map((p) => <Pick key={p.id} p={p} now={now} />)}</ul>
          <p className="bm-small">
            The final score counts, extra time included; a shoot-out is a draw. Picks are kept in this browser only, so clearing its data removes them.
          </p>
        </details>
      )}
      {total.played > 0 && (
        <ShareButton label="Share your score" what="beat" path={paths.predictions()} title="Beat the model" text={beatShareText(total)} className="bm-share" />
      )}
    </section>
  );
}
