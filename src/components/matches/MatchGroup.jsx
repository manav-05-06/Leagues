import { useState, useMemo } from 'react';
import { ChevronDown } from 'lucide-react';
import MatchRow from './MatchRow.jsx';
import { isGroupCollapsed, toggleGroupCollapsed } from '../../ui/collapsedGroups.js';
import { scarfColor } from '../../ui/leagueColors.js';

export default function MatchGroup({ group, onMatchClick, bigReasons }) {
  const [collapsedState, setCollapsedState] = useState(() => {
    return isGroupCollapsed(group.id);
  });

  const liveCount = useMemo(() => {
    return (group.matches || []).filter((m) => m.status === 'live').length;
  }, [group.matches]);

  const handleToggle = () => {
    const updated = toggleGroupCollapsed(group.id);
    setCollapsedState(updated.includes(group.id));
  };

  const matches = group.matches || [];

  return (
    <section className="match-group-section" aria-labelledby={`group-title-${group.id}`}>
      <span className="match-group-scarf" style={{ '--scarf': scarfColor(group.id) }} aria-hidden="true" />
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
              match={match}
              onMatchClick={onMatchClick}
              bigReason={bigReasons?.get(match.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
