import { Link } from 'react-router-dom';
import { usePlayerRecentMatches } from '../../hooks/useMatches';
import { matchHighlights, recentTotals } from '../../ui/playerMatches.js';
import { paths } from '../../routes.js';

const OUTCOME = { W: 'Won', D: 'Drew', L: 'Lost' };
const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function day(date) {
  const d = new Date(date);
  const opts = { day: 'numeric', month: 'short' };
  // A player who has been out for long: say which year it was.
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = '2-digit';
  return d.toLocaleDateString(undefined, opts);
}

/** The last matches the player appeared in, club and country, with what they did in each. */
export default function RecentMatches({ id, isKeeper }) {
  const { data, isLoading, isError, refetch } = usePlayerRecentMatches(id);
  if (!isLoading && !isError && !data?.length) return null;
  const t = recentTotals(data);
  return (
    <section className="pp-card pp-box" aria-labelledby="pp-recent-h" aria-busy={isLoading}>
      <div className="pp-box-head">
        <h2 id="pp-recent-h" className="pc-h">Recent matches</h2>
        {data?.length > 0 && !isKeeper && (
          <p className="pp-sub">{many(t.goals, 'goal')}, {many(t.assists, 'assist')} in the last {t.played}</p>
        )}
      </div>
      {isLoading && <div aria-hidden="true">{[0, 1, 2, 3].map((i) => <span key={i} className="pc-skel pp-skel-row" />)}</div>}
      {!isLoading && isError && (
        <div className="pc-retry">
          <p className="pc-note">Couldn&apos;t load the recent matches.</p>
          <button type="button" className="pc-btn" onClick={() => refetch()}>Try again</button>
        </div>
      )}
      {data?.length > 0 && (
        <>
          <ol className="pp-matches">
            {data.map((m) => <MatchRow key={m.id} m={m} isKeeper={isKeeper} />)}
          </ol>
          <p className="pc-note pc-small">Matches they played in, every competition. Times on the pitch are ESPN&apos;s.</p>
        </>
      )}
    </section>
  );
}

function MatchRow({ m, isKeeper }) {
  const marks = matchHighlights(m.numbers, isKeeper);
  const mins = m.numbers?.minutes;
  const sub = m.numbers?.subIns > 0;
  const time = mins ? `${sub ? 'Sub, ' : ''}${mins} min` : sub ? 'Sub' : '';
  return (
    <li>
      <Link className="pp-match" to={paths.match({ id: m.id, home: m.homeTeam, away: m.awayTeam })}>
        <time className="pp-match-day" dateTime={m.date}>{day(m.date)}</time>
        {m.opponent.logo
          ? <img src={m.opponent.logo} alt="" width="28" height="28" loading="lazy" />
          : <span className="pp-blank" aria-hidden="true" />}
        <span className="pp-match-info">
          <span className="pp-match-opp">{m.home ? 'v' : 'at'} {m.opponent.name}</span>
          <span className="pp-sub">{[m.competition, time].filter(Boolean).join(' · ')}</span>
          {marks.length > 0 && (
            <span className="pp-marks">
              {marks.map((x) => <span key={x.key} className={`pp-mark is-${x.key}`}>{x.label}</span>)}
            </span>
          )}
        </span>
        <span className="pp-match-score">
          <span className={`pp-outcome is-${m.outcome}`}>
            <span aria-hidden="true">{m.outcome}</span>
            <span className="sr-only">{OUTCOME[m.outcome]}</span>
          </span>
          {/* Their team's goals first, as the W, D or L reads. */}
          <span className="pp-score">{m.gf}–{m.ga}</span>
        </span>
      </Link>
    </li>
  );
}
