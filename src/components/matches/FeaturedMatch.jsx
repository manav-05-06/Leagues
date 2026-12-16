import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../routes.js';
import { countdownParts, statusCell } from '../../ui/matchFormat.js';
import { featuredKits } from '../../ui/kitColors.js';
import { importanceReason } from '../../ui/importance.js';
import { rememberFlight } from '../../ui/matchFlight.js';
import FlipDigit from '../motion/FlipDigit.jsx';

// Re-render once a minute so the countdown stays current.
function useMinuteClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60 * 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function Crest({ team, side }) {
  if (team?.logo) {
    return <img src={team.logo} alt="" data-fly={side} className="featured-crest" width={56} height={56} />;
  }
  return <span className="featured-crest featured-crest-fallback" aria-hidden="true" />;
}

/**
 * The match of the day, at the top of every day's matches: the two kit colours meet on a diagonal behind a big
 * scoreboard score. featuredKits() darkens kit colours just enough for white text.
 */
export default function FeaturedMatch({ match, onMatchClick, ctx }) {
  const now = useMinuteClock();
  if (!match) return null;

  const home = match.homeTeam || {};
  const away = match.awayTeam || {};
  const colors = featuredKits(home, away);
  const status = statusCell(match);
  const isLive = match.status === 'live';
  const isFinished = match.status === 'finished';
  const hasScore = isLive || isFinished;
  const homeScore = home.score ?? match.score?.home ?? 0;
  const awayScore = away.score ?? match.score?.away ?? 0;
  const countdown = match.status === 'upcoming' ? countdownParts(match.kickoff, now) : [];
  const reason = importanceReason(match, ctx);
  const baseBand = isLive
    ? `Live now · ${status.text}`
    : isFinished
      ? 'Full-time'
      : `Kick-off ${status.text}`;
  const band = reason ? `${baseBand} · ${reason}` : baseBand;

  const scoreLabel = hasScore
    ? `${home.name} ${homeScore}, ${away.name} ${awayScore}`
    : `${home.name} versus ${away.name}, kick-off ${status.text}`;

  return (
    <Link
      to={paths.match(match)}
      className={`featured-match ${isLive ? 'is-live' : ''}`}
      style={{ '--home': colors.home, '--away': colors.away }}
      onClick={(e) => { rememberFlight(match.id, e.currentTarget); onMatchClick?.(match); }}
      aria-label={`Match of the day: ${scoreLabel}. ${match.league || ''}`}
    >
      <span className="featured-split">
        <span className="featured-top">
          <span className="featured-tag">Match of the day</span>
          <span className="featured-league">{match.league}</span>
        </span>

        <span className="featured-body">
          <span className="featured-team featured-team-home">
            <Crest team={home} side="home" />
            <span className="featured-team-name">{home.shortName || home.name}</span>
          </span>

          <span className={`featured-score tabular-nums ${isLive ? 'live' : ''}`}>
            {hasScore
              ? <span data-fly="score"><FlipDigit key={`h${match.id}`} value={homeScore} />–<FlipDigit key={`a${match.id}`} value={awayScore} /></span>
              : status.text}
          </span>

          <span className="featured-team featured-team-away">
            <Crest team={away} side="away" />
            <span className="featured-team-name">{away.shortName || away.name}</span>
          </span>
        </span>
      </span>
      <span className="featured-band">
        <span className="featured-band-text">
          {isLive && <span className="live-pulse-dot" aria-hidden="true" />}
          {band}
        </span>
        {countdown.length > 0 && (
          <span className="featured-count">
            {countdown.map((p) => (
              <span key={p.unit}><b><FlipDigit value={p.n} /></b>{p.unit}</span>
            ))}
          </span>
        )}
      </span>
    </Link>
  );
}
