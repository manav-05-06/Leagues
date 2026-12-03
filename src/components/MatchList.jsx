import { useState, useEffect, useMemo } from 'react';
import MatchGroup from './matches/MatchGroup.jsx';
import MatchRow from './matches/MatchRow.jsx';
import { groupByLeague as groupMatchesByLeague, groupByDate as groupMatchesByDate, sortMatches } from '../ui/matchFormat.js';

export default function MatchList({
  matches = [],
  onMatchClick,
  groupByLeague = false,
  isFlat = false,
}) {
  const [visibleCount, setVisibleCount] = useState(60);

  useEffect(() => {
    setVisibleCount(60);
  }, [matches]);

  const sortedMatches = useMemo(() => {
    return sortMatches(matches);
  }, [matches]);

  const leagueGroups = useMemo(() => {
    if (!groupByLeague) return [];
    return groupMatchesByLeague(matches);
  }, [matches, groupByLeague]);

  const dateGroups = useMemo(() => {
    if (groupByLeague || isFlat) return [];
    const sliced = sortedMatches.slice(0, visibleCount);
    return groupMatchesByDate(sliced);
  }, [sortedMatches, visibleCount, groupByLeague, isFlat]);

  if (!matches || matches.length === 0) {
    return (
      <div className="no-matches" style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
        <p>No matches found for this selection.</p>
      </div>
    );
  }

  // Flat list (e.g. for /saved)
  if (isFlat) {
    return (
      <ul className="match-group-list" role="list">
        {sortedMatches.map((match) => (
          <MatchRow
            key={match.id}
            match={match}
            onMatchClick={onMatchClick}
          />
        ))}
      </ul>
    );
  }

  // Day View: Grouped by Competition
  if (groupByLeague) {
    return (
      <div className="match-groups-wrapper">
        {leagueGroups.map((group) => (
          <MatchGroup
            key={group.id}
            group={group}
            onMatchClick={onMatchClick}
          />
        ))}
      </div>
    );
  }

  // League View: Grouped by Date with pagination
  return (
    <div className="match-groups-wrapper">
      {dateGroups.map((group) => (
        <MatchGroup
          key={group.id}
          group={group}
          onMatchClick={onMatchClick}
        />
      ))}
      {visibleCount < sortedMatches.length && (
        <div className="show-more-container" style={{ textAlign: 'center', padding: '1.5rem 0' }}>
          <button
            type="button"
            className="show-more-btn"
            onClick={() => setVisibleCount((prev) => prev + 60)}
          >
            Show more matches (+60)
          </button>
        </div>
      )}
    </div>
  );
}
