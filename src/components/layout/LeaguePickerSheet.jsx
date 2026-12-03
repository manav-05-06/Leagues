import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Search, Trophy } from 'lucide-react';
import Modal from '../Modal.jsx';
import { useAppStore } from '../../store.js';
import { paths } from '../../routes.js';
import { ALL_LEAGUES, LEAGUE_CATEGORIES } from '../../constants/leagues.js';

export default function LeaguePickerSheet({ isOpen, onClose }) {
  const [search, setSearch] = useState('');
  const selectedLeague = useAppStore((s) => s.selectedLeague);

  // 19 competitions excluding 'all'
  const competitions = useMemo(() => {
    return ALL_LEAGUES.filter((l) => l.id !== 'all');
  }, []);

  const filteredCompetitions = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return competitions;
    return competitions.filter((l) =>
      l.name.toLowerCase().includes(term) || l.id.toLowerCase().includes(term)
    );
  }, [competitions, search]);

  // Categories skipping 'all'
  const categories = useMemo(() => {
    return LEAGUE_CATEGORIES.filter((c) => c.id !== 'all');
  }, []);

  // Group by category
  const grouped = useMemo(() => {
    const map = {};
    categories.forEach((cat) => {
      map[cat.id] = [];
    });
    filteredCompetitions.forEach((l) => {
      if (map[l.category]) {
        map[l.category].push(l);
      } else if (map['top']) {
        map['top'].push(l);
      }
    });
    return map;
  }, [categories, filteredCompetitions]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className="league-picker-modal"
      ariaLabel="Competitions selector"
    >
      <div className="league-picker-header">
        <h2 className="league-picker-title">Competitions</h2>
      </div>

      <div className="league-picker-search-wrapper">
        <Search size={16} className="league-picker-search-icon" aria-hidden="true" />
        <input
          type="search"
          placeholder="Search competitions…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="league-picker-search-input"
          aria-label="Search competitions"
          autoFocus
        />
      </div>

      <div className="league-picker-body">
        {filteredCompetitions.length === 0 ? (
          <div className="league-picker-empty">
            No competitions found for &ldquo;{search}&rdquo;
          </div>
        ) : (
          categories.map((cat) => {
            const list = grouped[cat.id] || [];
            if (list.length === 0) return null;
            const CatIcon = cat.icon || Trophy;

            return (
              <div key={cat.id} className="league-picker-category">
                <div className="league-picker-category-header">
                  <CatIcon size={14} className="league-picker-category-icon" aria-hidden="true" />
                  <span className="league-picker-category-title">{cat.label}</span>
                </div>
                <div className="league-picker-grid">
                  {list.map((league) => {
                    const isActive = selectedLeague === league.id;
                    return (
                      <Link
                        key={league.id}
                        to={paths.league(league.id)}
                        onClick={onClose}
                        className={`league-picker-item ${isActive ? 'active' : ''}`}
                        aria-current={isActive ? 'page' : undefined}
                      >
                        {league.logo ? (
                          <img
                            src={league.logo}
                            alt=""
                            className="league-picker-item-logo"
                            width={22}
                            height={22}
                            loading="lazy"
                          />
                        ) : (
                          <span className="league-picker-item-icon" aria-hidden="true">
                            {league.icon || '⚽'}
                          </span>
                        )}
                        <span className="league-picker-item-name">{league.name}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </Modal>
  );
}
