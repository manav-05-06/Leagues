import { useRef, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useAppStore } from '../../store.js';
import { paths } from '../../routes.js';
import { getVisibleChips } from '../../ui/leagueOrder.js';

export default function LeagueChips({ onMoreClick }) {
  const selectedLeague = useAppStore((s) => s.selectedLeague);
  const location = useLocation();
  const activeChipRef = useRef(null);

  const chips = getVisibleChips(selectedLeague);

  useEffect(() => {
    if (activeChipRef.current) {
      activeChipRef.current.scrollIntoView({
        inline: 'center',
        block: 'nearest',
        behavior: 'smooth',
      });
    }
  }, [selectedLeague]);

  return (
    <div className="league-chips-container" role="region" aria-label="Competition filter">
      <div className="league-chips" role="tablist">
        {chips.map((chip) => {
          const isAll = chip.id === 'all';
          const isActive = isAll
            ? location.pathname === '/' && selectedLeague === 'all'
            : selectedLeague === chip.id;
          const href = isAll ? paths.home() : paths.league(chip.id);

          return (
            <Link
              key={chip.id}
              ref={isActive ? activeChipRef : null}
              to={href}
              className={`league-chip ${isActive ? 'active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
            >
              {chip.logo ? (
                <img
                  src={chip.logo}
                  alt=""
                  className="league-chip-logo"
                  width={18}
                  height={18}
                  loading="lazy"
                />
              ) : (
                <span className="league-chip-icon" aria-hidden="true">
                  {chip.icon || '⚽'}
                </span>
              )}
              <span className="league-chip-name">{chip.name}</span>
            </Link>
          );
        })}

        <button
          type="button"
          className="league-chip league-chip-more"
          onClick={onMoreClick}
          aria-label="More competitions"
        >
          <span>More</span>
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
