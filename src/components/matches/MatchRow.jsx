import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import { paths } from '../../routes.js';
import { statusCell, winnerSide, countdown } from '../../ui/matchFormat.js';
import { useAppStore } from '../../store.js';
import { rememberFlight } from '../../ui/matchFlight.js';
import { visible } from '../../utils/teamColors.js';
import TableMove from '../TableMove.jsx';

// Kit colour for the row's edge bar; neutral grey when ESPN has no colour.
const kitColor = (team) => (team?.color ? visible(team.color) : '#6e6e73');

/** Which side's score went up between two "h – a" readings, or null. */
function scorer(prev, next) {
  const p = String(prev ?? '').split(' – ').map((n) => parseInt(n, 10));
  const n = String(next ?? '').split(' – ').map((x) => parseInt(x, 10));
  if (p.length !== 2 || n.length !== 2 || p.some(Number.isNaN) || n.some(Number.isNaN)) return null;
  if (n[0] > p[0]) return 'home';
  if (n[1] > p[1]) return 'away';
  return null;
}

export default function MatchRow({ match, onMatchClick, bigReason, rowRef, moves }) {
  const favorites = useAppStore((s) => s.favorites);
  const toggleFavorite = useAppStore((s) => s.toggleFavorite);
  const liveScore = match?.status === 'live'
    ? `${match.homeTeam?.score ?? match.score?.home ?? ''} – ${match.awayTeam?.score ?? match.score?.away ?? ''}`
    : null;
  // A goal while the row is on screen: remember who scored (adjusted while
  // rendering), so the score and that team flash once. Not on first sight.
  const [seenScore, setSeenScore] = useState(liveScore);
  const [goal, setGoal] = useState(null);
  if (liveScore !== seenScore) {
    setSeenScore(liveScore);
    const side = liveScore ? scorer(seenScore, liveScore) : null;
    if (side) setGoal({ side, score: liveScore });
  }

  if (!match) return null;

  const isSaved = favorites.includes(match.id);
  const winner = winnerSide(match);
  const status = statusCell(match);

  const home = match.homeTeam || {};
  const away = match.awayTeam || {};
  const homeScore = home.score ?? match.score?.home ?? '–';
  const awayScore = away.score ?? match.score?.away ?? '–';
  const hasScore = match.status === 'live' || match.status === 'finished';

  const scoreText = hasScore ? `${homeScore} – ${awayScore}` : '–';
  const srLabel = `${home.name || 'Home'} ${scoreText} ${away.name || 'Away'}, ${status.text || match.status}${bigReason ? `, big match: ${bigReason}` : ''}`;

  const handleSaveClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleFavorite(match.id);
  };

  const handleMatchClick = (e) => {
    rememberFlight(match.id, e.currentTarget.closest('.match-row'));
    if (onMatchClick) {
      onMatchClick(match);
    }
  };

  return (
    <li className="match-row-item" ref={rowRef}>
      <div className={`match-row ${match.status === 'live' ? 'is-live' : ''} ${bigReason ? 'is-big' : ''}`}>
        {/* Keyed by the score: each goal restarts the flash (CSS, runs once). */}
        {goal && <span key={goal.score} className="goal-glow" aria-hidden="true" />}
        <span className="kit-bar" style={{ '--kit': kitColor(home) }} aria-hidden="true" />
        {/* Full-row match link overlay */}
        <Link
          to={paths.match(match)}
          className="match-row-overlay"
          onClick={handleMatchClick}
          aria-label={srLabel}
        />

        {/* Column 1: Status */}
        <div
          className="match-row-col match-row-status"
          title={status.title || (match.status === 'upcoming' ? countdown(match.kickoff) || undefined : undefined)}
        >
          {status.isLive && <span className="live-pulse-dot" aria-hidden="true" />}
          <span className={`match-status-text ${status.isLive ? 'live' : ''} tabular-nums`}>
            {status.text}
          </span>
          {bigReason && (
            <span className="big-tag" title={`Big match: ${bigReason}`}>BIG</span>
          )}
        </div>

        {/* Column 2: Home Team */}
        <div className={`match-row-col match-row-home ${winner === 'home' ? 'is-winner' : ''} ${goal?.side === 'home' ? 'just-scored' : ''}`}>
          {home.id && moves?.get(String(home.id)) && <TableMove {...moves.get(String(home.id))} />}
          <span className="team-name home-name" title={home.name}>
            {home.shortName || home.name || 'Home'}
          </span>
          {home.id ? (
            <Link
              to={paths.team({ id: home.id, name: home.name })}
              className="team-crest-link"
              onClick={(e) => e.stopPropagation()}
              title={home.name}
              aria-label={home.name}
            >
              {home.logo ? (
                <img
                  src={home.logo}
                  alt=""
                  data-fly="home"
                  className="team-crest-img"
                  width={20}
                  height={20}
                  loading="lazy"
                />
              ) : (
                <span className="team-crest-fallback" aria-hidden="true" />
              )}
            </Link>
          ) : (
            <span className="team-crest-fallback" aria-hidden="true" />
          )}
        </div>

        {/* Column 3: Score */}
        <div className={`match-row-col match-row-score ${match.status === 'live' ? 'live' : ''} tabular-nums`}>
          <span key={goal?.score || 'score'} className={goal ? 'score-pop' : undefined} data-fly={hasScore ? 'score' : undefined}>{scoreText}</span>
        </div>

        {/* Column 4: Away Team */}
        <div className={`match-row-col match-row-away ${winner === 'away' ? 'is-winner' : ''} ${goal?.side === 'away' ? 'just-scored' : ''}`}>
          {away.id ? (
            <Link
              to={paths.team({ id: away.id, name: away.name })}
              className="team-crest-link"
              onClick={(e) => e.stopPropagation()}
              title={away.name}
              aria-label={away.name}
            >
              {away.logo ? (
                <img
                  src={away.logo}
                  alt=""
                  data-fly="away"
                  className="team-crest-img"
                  width={20}
                  height={20}
                  loading="lazy"
                />
              ) : (
                <span className="team-crest-fallback" aria-hidden="true" />
              )}
            </Link>
          ) : (
            <span className="team-crest-fallback" aria-hidden="true" />
          )}
          <span className="team-name away-name" title={away.name}>
            {away.shortName || away.name || 'Away'}
          </span>
          {away.id && moves?.get(String(away.id)) && <TableMove {...moves.get(String(away.id))} />}
        </div>

        {/* Column 5: Save Star (the away kit bar follows) */}
        <div className="match-row-col match-row-save">
          <button
            type="button"
            className={`match-save-btn ${isSaved ? 'is-saved' : ''}`}
            onClick={handleSaveClick}
            aria-pressed={isSaved}
            aria-label={isSaved ? 'Remove saved match' : 'Save match'}
            title={isSaved ? 'Remove saved match' : 'Save match'}
          >
            <Star
              size={18}
              fill={isSaved ? 'var(--accent)' : 'none'}
              color={isSaved ? 'var(--accent)' : 'var(--text-2)'}
              aria-hidden="true"
            />
          </button>
        </div>
        <span className="kit-bar" style={{ '--kit': kitColor(away) }} aria-hidden="true" />
      </div>
    </li>
  );
}
