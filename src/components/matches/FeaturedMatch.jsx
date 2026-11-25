import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../routes.js';
import { countdown, statusCell } from '../../ui/matchFormat.js';
import { resolveTeamColors } from '../../utils/teamColors.js';

// Re-render once a minute so "Kick-off in 2h 15m" stays current.
function useMinuteClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60 * 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function Crest({ team }) {
  if (team?.logo) {
    return <img src={team.logo} alt="" className="featured-crest" width={48} height={48} />;
  }
  return <span className="featured-crest featured-crest-fallback" aria-hidden="true" />;
}

export default function FeaturedMatch({ match, onMatchClick }) {
  const now = useMinuteClock();
  if (!match) return null;

  const home = match.homeTeam || {};
  const away = match.awayTeam || {};
  const colors = resolveTeamColors(home, away);
  const status = statusCell(match);
  const isLive = match.status === 'live';
  const hasScore = isLive || match.status === 'finished';
  const homeScore = home.score ?? match.score?.home ?? 0;
  const awayScore = away.score ?? match.score?.away ?? 0;
  const untilKickoff = match.status === 'upcoming' ? countdown(match.kickoff, now) : null;

  let statusLine = status.text;
  if (match.status === 'finished') statusLine = 'Full time';
  else if (untilKickoff) statusLine = `Kick-off ${untilKickoff}`;

  const scoreLabel = hasScore
    ? `${home.name} ${homeScore}, ${away.name} ${awayScore}`
    : `${home.name} versus ${away.name}`;

  return (
    <Link
      to={paths.match(match)}
      className={`featured-match ${isLive ? 'is-live' : ''}`}
      style={{ '--home': colors.home, '--away': colors.away }}
      onClick={() => onMatchClick?.(match)}
      aria-label={`Featured match: ${scoreLabel}. ${statusLine}. ${match.league || ''}`}
    >
      <span className="featured-kicker">Featured · {match.league}</span>

      <span className="featured-body">
        <span className="featured-team featured-team-home">
          <Crest team={home} />
          <span className="featured-team-name">{home.name}</span>
        </span>

        <span className="featured-centre">
          {hasScore ? (
            <span className={`featured-score tabular-nums ${isLive ? 'live' : ''}`}>
              {homeScore}
              <span className="featured-score-sep" aria-hidden="true">–</span>
              {awayScore}
            </span>
          ) : (
            <span className="featured-score featured-ko tabular-nums">{status.text}</span>
          )}
          <span className={`featured-status ${isLive ? 'live' : ''}`}>
            {isLive && <span className="live-pulse-dot" aria-hidden="true" />}
            {statusLine}
          </span>
        </span>

        <span className="featured-team featured-team-away">
          <Crest team={away} />
          <span className="featured-team-name">{away.name}</span>
        </span>
      </span>
    </Link>
  );
}
