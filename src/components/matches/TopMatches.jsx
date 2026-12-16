import { Link } from 'react-router-dom';
import { paths } from '../../routes.js';
import { statusCell } from '../../ui/matchFormat.js';
import { importanceReason } from '../../ui/importance.js';
import { rememberFlight } from '../../ui/matchFlight.js';

function Side({ team, align }) {
  return (
    <span className={`top-match-team ${align}`}>
      {team.logo
        ? <img src={team.logo} alt="" data-fly={align} className="top-match-crest" width={22} height={22} loading="lazy" />
        : <span className="top-match-crest top-match-crest-fallback" aria-hidden="true" />}
      <span className="top-match-name">{team.shortName || team.abbr || team.name}</span>
    </span>
  );
}

/** "Top matches" strip under the featured card: the day's other big games. */
export default function TopMatches({ matches = [], ctx, onMatchClick }) {
  if (!matches.length) return null;
  return (
    <section className="top-matches" aria-labelledby="top-matches-title">
      <h2 id="top-matches-title" className="top-matches-title">Top matches</h2>
      <ul className="top-matches-list">
        {matches.map((m) => {
          const home = m.homeTeam || {};
          const away = m.awayTeam || {};
          const status = statusCell(m);
          const isLive = m.status === 'live';
          const hasScore = isLive || m.status === 'finished';
          const centre = hasScore ? `${m.score?.home ?? 0}–${m.score?.away ?? 0}` : status.text;
          const reason = importanceReason(m, ctx);
          return (
            <li key={m.id}>
              <Link
                to={paths.match(m)}
                className={`top-match ${isLive ? 'is-live' : ''}`}
                onClick={(e) => { rememberFlight(m.id, e.currentTarget); onMatchClick?.(m); }}
                aria-label={`${home.name} ${hasScore ? centre : 'versus'} ${away.name}, ${m.league || ''}${reason ? `, ${reason}` : ''}`}
              >
                <span className="top-match-top">
                  <span className="top-match-league">{m.league}</span>
                  {reason && <span className="top-match-reason">{reason}</span>}
                </span>
                <span className="top-match-body">
                  <Side team={home} align="home" />
                  <span className={`top-match-centre tabular-nums ${isLive ? 'live' : ''}`}>
                    {isLive && <span className="live-pulse-dot" aria-hidden="true" />}
                    <span data-fly={hasScore ? 'score' : undefined}>{centre}</span>
                  </span>
                  <Side team={away} align="away" />
                </span>
                {hasScore && <span className={`top-match-state ${isLive ? 'live' : ''}`}>{status.text}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
