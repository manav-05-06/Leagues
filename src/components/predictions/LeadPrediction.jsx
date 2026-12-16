import { Link } from 'react-router-dom';
import Chances from './Chances.jsx';
import { PickButtons } from './BeatModel.jsx';
import { leagueName } from '../../ui/accuracy.js';
import { darkCrest } from '../../ui/crest.js';
import { featuredKits } from '../../ui/kitColors.js';
import { COLORS } from '../../ui/predictionColors.js';
import { dayLabel, kickoffTime, localDayKey } from '../../ui/weekPredictions.js';
import { paths } from '../../routes.js';

/** The week's biggest match, across the two kits, with its reasons in full. `foot`: the card's last line. */
export default function LeadPrediction({ match, now, foot }) {
  const { home, away, reasoning } = match;
  const known = home.color && away.color;
  const kits = known ? featuredKits(home, away) : featuredKits({ color: COLORS.home }, { color: COLORS.away });
  const day = dayLabel(localDayKey(match.kickoff), localDayKey(new Date(now).toISOString()));
  const side = (team) => (
    <span className="wp-lead-team">
      {team.logo && <img src={darkCrest(team.logo, 160)} alt="" width="80" height="80" />}
      <span>{team.name}</span>
    </span>
  );
  return (
    <article className="wp-lead" style={{ '--home': kits.home, '--away': kits.away }}>
      <Link to={paths.match({ id: match.event_id, home: home.name, away: away.name })} className="wp-lead-board">
        <span className="wp-lead-top">
          <span className="wp-lead-tag">Match of the week</span>
          <span>{leagueName(match.league)}</span>
        </span>
        {side(home)}
        <span className="wp-lead-when"><b>{kickoffTime(match.kickoff)}</b>{day}</span>
        {side(away)}
      </Link>
      <div className="wp-lead-body">
        <div className="wp-lead-main">
          <Chances match={match} />
          <PickButtons match={match} now={now} />
        </div>
        {reasoning && (
          <div className="wp-why">
            <p className="wp-verdict">{reasoning.verdict}</p>
            <ul>{reasoning.points.map((point) => <li key={point}>{point}</li>)}</ul>
          </div>
        )}
      </div>
      {foot}
    </article>
  );
}
