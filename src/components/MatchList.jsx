import { useState, useMemo } from 'react';
import MatchGroup from './matches/MatchGroup.jsx';
import MatchRow from './matches/MatchRow.jsx';
import { isBigMatch, importanceReason } from '../ui/importance.js';
import { masonryColumns, groupSize } from '../ui/masonry.js';
import { isGroupCollapsed } from '../ui/collapsedGroups.js';
import { useColumnCount } from '../hooks/useColumnCount.js';
import { groupByLeague as groupMatchesByLeague, groupByDate as groupMatchesByDate, sortMatches } from '../ui/matchFormat.js';

export default function MatchList({
  matches = [],
  onMatchClick,
  groupByLeague = false,
  isFlat = false,
  importanceCtx,
  maxColumns,
}) {
  const [visibleCount, setVisibleCount] = useState(60);
  // A new list starts from the top again (adjusted while rendering, not in an
  // effect). Same matches with fresher scores (polled while live) is not a new
  // list, so "Show more" stays open.
  const listKey = useMemo(() => (matches || []).map((m) => m.id).join(','), [matches]);
  const [shownFor, setShownFor] = useState(listKey);
  if (shownFor !== listKey) {
    setShownFor(listKey);
    setVisibleCount(60);
  }

  const sortedMatches = useMemo(() => {
    return sortMatches(matches);
  }, [matches]);

  // BIG tag: match id -> why it's big (neutral: following a team doesn't count).
  const bigReasons = useMemo(() => {
    const ctx = { ...importanceCtx, followedIds: [] };
    const out = new Map();
    for (const m of matches || []) {
      if (isBigMatch(m, ctx)) out.set(m.id, importanceReason(m, ctx) || 'Big match');
    }
    return out;
  }, [matches, importanceCtx]);

  // Fewer columns when something sits beside the list (the team panel).
  const columnCount = Math.min(useColumnCount(), maxColumns || Infinity);

  const leagueGroups = useMemo(() => {
    if (!groupByLeague) return [];
    return groupMatchesByLeague(matches, importanceCtx);
  }, [matches, groupByLeague, importanceCtx]);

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
            bigReason={bigReasons.get(match.id)}
          />
        ))}
      </ul>
    );
  }

  // Day View: Grouped by Competition
  if (groupByLeague) {
    // Row-first masonry: the top row reads ranks 1, 2, 3 left to right.
    const columns = masonryColumns(leagueGroups, Math.min(columnCount, leagueGroups.length), (g) => groupSize(g, isGroupCollapsed(g.id)));
    return (
      <div className="match-groups-masonry" style={{ '--cols': columns.length }}>
        {columns.map((col, i) => (
          <div className="match-groups-col" key={i}>
            {col.map((group) => (
              <MatchGroup
                key={group.id}
                group={group}
                onMatchClick={onMatchClick}
                bigReasons={bigReasons}
              />
            ))}
          </div>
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
          bigReasons={bigReasons}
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
