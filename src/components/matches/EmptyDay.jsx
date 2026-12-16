import { Link } from 'react-router-dom';
import { paths } from '../../routes.js';
import { isTodayKey } from '../../api.js';
import { shiftDate, toIsoDateKey, parseDate } from '../../ui/dateStrip.js';

function formatDay(dateKey) {
  const d = parseDate(toIsoDateKey(dateKey));
  if (!d || Number.isNaN(d.getTime())) return 'this day';
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

/**
 * Shown when the (filtered) list is empty.
 * - mode "day": a day with no matches in the chosen filter, with day buttons
 * - mode "league": a season with no matches
 * - teamLabel: the team filter left nothing (the team, or the typed text), with a button to clear it
 */
export default function EmptyDay({ mode = 'day', statusFilter = 'all', selectedDate, onDateChange, teamLabel = null, onClearTeam }) {
  if (teamLabel) {
    const when = mode === 'league' ? 'this season' : `on ${formatDay(selectedDate)}`;
    const kind = statusFilter === 'live' ? 'live matches' : statusFilter === 'upcoming' ? 'matches to come'
      : statusFilter === 'finished' ? 'finished matches' : 'matches';
    return (
      <div className="empty-state" role="status">
        <p className="empty-state-title">No {kind} for {teamLabel} {when}.</p>
        {onClearTeam && (
          <div className="empty-state-actions">
            <button type="button" className="empty-state-btn" onClick={onClearTeam}>
              Show all teams
            </button>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'league') {
    return (
      <div className="empty-state" role="status">
        <p className="empty-state-title">No matches found for this season.</p>
        <p className="empty-state-text">Try another season from the menu above.</p>
      </div>
    );
  }

  const title =
    statusFilter === 'live'
      ? 'No live matches right now.'
      : statusFilter === 'upcoming'
        ? `No more matches to come on ${formatDay(selectedDate)}.`
        : statusFilter === 'finished'
          ? `No finished matches yet on ${formatDay(selectedDate)}.`
          : `No matches on ${formatDay(selectedDate)}.`;

  const isToday = isTodayKey(selectedDate);

  return (
    <div className="empty-state" role="status">
      <p className="empty-state-title">{title}</p>
      {onDateChange && (
        <div className="empty-state-actions">
          <button type="button" className="empty-state-btn" onClick={() => onDateChange(shiftDate(selectedDate, -1))}>
            ← Previous day
          </button>
          {!isToday && (
            <button
              type="button"
              className="empty-state-btn"
              onClick={() => onDateChange(toIsoDateKey(new Date()))}
            >
              Today
            </button>
          )}
          <button type="button" className="empty-state-btn" onClick={() => onDateChange(shiftDate(selectedDate, 1))}>
            Next day →
          </button>
        </div>
      )}
      <p className="empty-state-text">While you wait: <Link to={paths.guess()}>guess today’s player</Link>.</p>
    </div>
  );
}
