// Team filter on the matches page: type to search teams, or pick one from the
// list. A picked team shows as a chip with a link to its team page.
import { Link } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { paths } from '../../routes.js';

export default function TeamFilter({
  teams = [],
  teamFilter = null,
  teamQuery = '',
  onTeamChange,
  onQueryChange,
  shownCount,
  totalCount,
}) {
  // The picked team stays in the list even if a refresh drops it.
  const options = teamFilter && !teams.some((t) => t.id === teamFilter.id)
    ? [...teams, teamFilter]
    : teams;
  const filtering = Boolean(teamFilter || teamQuery.trim());

  const pick = (id) => onTeamChange(options.find((t) => t.id === id) || null);

  return (
    <div className="team-filter" role="search" aria-label="Team filter">
      <div className="team-filter-row">
        <label className="team-filter-search">
          <Search size={16} aria-hidden="true" className="team-filter-search-icon" />
          <span className="sr-only">Search for a team</span>
          <input
            type="search"
            className="team-filter-input"
            placeholder="Search for a team…"
            value={teamQuery}
            onChange={(e) => onQueryChange(e.target.value)}
            autoComplete="off"
            enterKeyHint="search"
          />
          {teamQuery && (
            <button
              type="button"
              className="team-filter-input-clear"
              onClick={() => onQueryChange('')}
              aria-label="Clear team search"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </label>
        <select
          className="team-filter-select"
          value={teamFilter?.id || ''}
          onChange={(e) => pick(e.target.value)}
          aria-label="Show one team's matches"
        >
          <option value="">All teams</option>
          {options.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
      </div>

      {filtering && (
        <div className="team-filter-active">
          {teamFilter && (
            <span className="team-filter-chip">
              <strong>{teamFilter.name}</strong>
              <Link className="team-filter-chip-link" to={paths.team(teamFilter)}>
                Team page
              </Link>
              <button
                type="button"
                className="team-filter-chip-clear"
                onClick={() => onTeamChange(null)}
                aria-label={`Show all teams, not just ${teamFilter.name}`}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </span>
          )}
          {Number.isFinite(shownCount) && Number.isFinite(totalCount) && (
            <span className="team-filter-count" aria-live="polite">
              Showing <span className="tabular-nums">{shownCount}</span> of{' '}
              <span className="tabular-nums">{totalCount}</span> matches
            </span>
          )}
        </div>
      )}
    </div>
  );
}
