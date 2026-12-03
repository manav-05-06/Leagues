import { Link } from 'react-router-dom';
import TeamLogo from '../TeamLogo';
import { formatKickoff } from '../../api';
import { paths } from '../../routes.js';
import { BallIcon, CardIcon } from './MatchIcons';

/**
 * Match popup header: crests, full names, score, status, scorers under each
 * team, red cards, and ESPN's recap headline for finished matches.
 */
export default function MatchHeader({ match, home, away, kits, scorers, reds, recap }) {
  const { status } = match;
  const showScore = status !== 'upcoming' && status !== 'postponed';

  let statusLabel;
  if (status === 'live') {
    statusLabel = (
      <span className="mc-status is-live">
        <span className="mc-live-dot" aria-hidden="true" />
        <span className="mc-tiny">Live</span>
        {match.statusDetail && <span>{match.statusDetail}</span>}
      </span>
    );
  } else if (status === 'finished') {
    const detail = match.statusDetail && match.statusDetail !== 'FT' ? match.statusDetail : 'Full-time';
    statusLabel = <span className="mc-status">{detail}</span>;
  } else if (status === 'postponed') {
    statusLabel = <span className="mc-status">{match.statusDetail || 'Postponed'}</span>;
  } else {
    statusLabel = <span className="mc-status">KO {match.kickoff ? formatKickoff(match.kickoff) : 'TBC'}</span>;
  }

  return (
    <header className="mc-header" style={{ '--home': kits.home, '--away': kits.away }}>
      <Team side="home" team={home} reds={reds.home} />

      <div className="mc-centre">
        {statusLabel}
        {showScore ? (
          <p className="mc-score" aria-label={`${home.name} ${match.score.home}, ${away.name} ${match.score.away}`}>
            <span>{match.score.home ?? 0}</span>
            <span className="mc-score-sep" aria-hidden="true">–</span>
            <span>{match.score.away ?? 0}</span>
          </p>
        ) : (
          <p className="mc-score mc-score-vs" aria-hidden="true">v</p>
        )}
        {match.league && <span className="mc-league">{match.league}</span>}
      </div>

      <Team side="away" team={away} reds={reds.away} />

      {(scorers.home.length > 0 || scorers.away.length > 0) && (
        <div className="mc-scorers">
          <Scorers list={scorers.home} side="home" />
          <BallIcon className="mc-scorers-ball" />
          <Scorers list={scorers.away} side="away" />
        </div>
      )}

      {recap && (
        <p className="mc-recap">
          {recap} <span className="mc-recap-src">via ESPN</span>
        </p>
      )}
    </header>
  );
}

function Team({ side, team, reds }) {
  const body = (
    <>
      <span className={`mc-crest mc-crest-${side}`}>
        <TeamLogo logo={team.logo} name={team.name} />
      </span>
      <span className="mc-team-name">
        {team.name}
        {reds > 0 && (
          <span className="mc-reds" title={`${reds} red card${reds > 1 ? 's' : ''}`}>
            <CardIcon colour="red" />
            {reds > 1 && reds}
          </span>
        )}
      </span>
    </>
  );
  if (!team.id) return <div className={`mc-team mc-team-${side}`}>{body}</div>;
  return (
    <Link
      to={paths.team({ id: team.id, name: team.name })}
      className={`mc-team mc-team-${side}`}
      title={`${team.name}: team page`}
    >
      {body}
    </Link>
  );
}

function Scorers({ list, side }) {
  return (
    <ul className={`mc-scorer-list mc-scorer-${side}`}>
      {list.map((s) => (
        <li key={s.name}>
          {s.name} <span className="mc-scorer-min">{s.minutes.join(', ')}</span>
        </li>
      ))}
    </ul>
  );
}
