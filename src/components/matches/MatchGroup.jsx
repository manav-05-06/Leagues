import { useEffect, useState, useMemo } from 'react';
import { ChevronDown } from 'lucide-react';
import MatchRow from './MatchRow.jsx';
import { useRowShift } from '../../hooks/useRowShift.js';
import { useStandings, useHeadToHeadResults } from '../../hooks/useMatches.js';
import { liveMovements } from '../../ui/leagueTable.js';
import { isGroupCollapsed, toggleGroupCollapsed } from '../../ui/collapsedGroups.js';
import { scarfColor } from '../../ui/leagueColors.js';

// Leagues whose scarf has unrolled on this visit: coming back from a match doesn't play it again.
const unrolled = new Set();

export default function MatchGroup({ group, onMatchClick, bigReasons }) {
  const [collapsedState, setCollapsedState] = useState(() => {
    return isGroupCollapsed(group.id);
  });

  const [firstSight] = useState(() => !unrolled.has(group.id));
  useEffect(() => { unrolled.add(group.id); }, [group.id]);

  const liveCount = useMemo(() => {
    return (group.matches || []).filter((m) => m.status === 'live').length;
  }, [group.matches]);

  const handleToggle = () => {
    const updated = toggleGroupCollapsed(group.id);
    setCollapsedState(updated.includes(group.id));
  };

  const matches = useMemo(() => group.matches || [], [group.matches]);
  // Live table movement (▲/▼) for teams playing now: this group's league
  // table (shared cache with the Tables page), when it has one.
  const liveMatch = matches.find((m) => m.status === 'live' && m.leagueSlug && m.seasonYear);
  const { data: standings } = useStandings(liveMatch?.leagueSlug, liveMatch ? String(liveMatch.seasonYear) : undefined, {
    enabled: Boolean(liveMatch),
    retry: 1,
  });
  const results = useHeadToHeadResults(liveMatch?.leagueSlug, liveMatch?.seasonYear, { enabled: Boolean(liveMatch) });
  const moves = useMemo(
    () => (liveMatch
      ? liveMovements(standings?.groups, matches, { slug: liveMatch.leagueSlug, season: liveMatch.seasonYear, results })
      : null),
    [liveMatch, standings, matches, results]
  );
  // Kick-offs and full times reorder the list: rows slide instead of jumping.
  const rowRef = useRowShift(collapsedState ? [] : matches.map((m) => String(m.id)));

  return (
    <section className="match-group-section" aria-labelledby={`group-title-${group.id}`}>
      <span className={`match-group-scarf ${firstSight ? 'unrolls' : ''}`} style={{ '--scarf': scarfColor(group.id) }} aria-hidden="true" />
      <button
        type="button"
        id={`group-title-${group.id}`}
        className="match-group-header"
        aria-expanded={!collapsedState}
        onClick={handleToggle}
      >
        <div className="match-group-header-left">
          {group.logo ? (
            <img
              src={group.logo}
              alt=""
              className="match-group-logo"
              width={18}
              height={18}
              loading="lazy"
            />
          ) : null}
          <span className="match-group-title">{group.name}</span>
        </div>

        <div className="match-group-header-right">
          {liveCount > 0 && (
            <span className="match-group-live-pill">
              <span className="live-pulse-dot" aria-hidden="true" />
              <span className="tabular-nums">{liveCount}</span>
            </span>
          )}
          <span className="match-group-count tabular-nums">{matches.length}</span>
          <ChevronDown
            size={16}
            className={`match-group-chevron ${collapsedState ? 'is-collapsed' : ''}`}
            aria-hidden="true"
          />
        </div>
      </button>

      {!collapsedState && (
        <ul className="match-group-list" role="list">
          {matches.map((match) => (
            <MatchRow
              key={match.id}
              rowRef={rowRef(String(match.id))}
              match={match}
              onMatchClick={onMatchClick}
              bigReason={bigReasons?.get(match.id)}
              moves={moves}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
