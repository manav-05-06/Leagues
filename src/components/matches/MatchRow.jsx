import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import { paths } from '../../routes.js';
import { statusCell, winnerSide, countdown } from '../../ui/matchFormat.js';
import { useAppStore } from '../../store.js';
import { visible } from '../../utils/teamColors.js';

// Kit colour for the row's edge bar; neutral grey when ESPN has no colour.
const kitColor = (team) => (team?.color ? visible(team.color) : '#6e6e73');

export default function MatchRow({ match, onMatchClick, bigReason }) {
  const favorites = useAppStore((s) => s.favorites);
  const toggleFavorite = useAppStore((s) => s.toggleFavorite);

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

  const handleMatchClick = () => {
    if (onMatchClick) {
      onMatchClick(match);
    }
  };

  return (
    <li className="match-row-item">
      <div className={`match-row ${match.status === 'live' ? 'is-live' : ''} ${bigReason ? 'is-big' : ''}`}>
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
        <div className={`match-row-col match-row-home ${winner === 'home' ? 'is-winner' : ''}`}>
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
          <span>{scoreText}</span>
        </div>

        {/* Column 4: Away Team */}
        <div className={`match-row-col match-row-away ${winner === 'away' ? 'is-winner' : ''}`}>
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
