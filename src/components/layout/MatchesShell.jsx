import { useMediaQuery, WIDE, EXTRA_WIDE } from '../../hooks/useMediaQuery.js';
import LeagueRail from './LeagueRail.jsx';
import MatchesAside from './MatchesAside.jsx';

/**
 * The matches pages' frame. Wide screens: competitions on the left, the page
 * in the middle, and on big screens the model's picks and a table on the
 * right. Smaller screens get just the page, as it was.
 * @param aside false to leave the right side out (something else needs the room)
 */
export default function MatchesShell({ league = 'all', season, aside = true, rail = league, children }) {
  const wide = useMediaQuery(WIDE);
  const extraWide = useMediaQuery(EXTRA_WIDE);
  if (!wide) return children;
  const showAside = extraWide && aside;
  return (
    <div className={`shell ${showAside ? 'has-side' : ''}`}>
      <LeagueRail selected={rail} />
      <div className="shell-main">{children}</div>
      {showAside && <MatchesAside key={league} league={league} season={season} />}
    </div>
  );
}
