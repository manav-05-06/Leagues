import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Search, X, ChevronRight, ArrowLeftRight } from 'lucide-react';
import { usePlayerSearch } from '../hooks/useMatches';
import PlayerPhoto from './PlayerPhoto';
import { paths } from '../routes.js';
import './PlayerSearch.css';

const SUGGESTIONS = [
  'Erling Haaland', 'Kylian Mbappé', 'Jude Bellingham', 'Lamine Yamal',
  'Vinícius Júnior', 'Mohamed Salah', 'Harry Kane', 'Bukayo Saka', 'Florian Wirtz',
];

/** Players page (Terrace style): search ESPN for any footballer, open their card. */
export default function PlayerSearch({ onPlayerSelect }) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);

  const { data: results = [], isLoading, isFetching, error } = usePlayerSearch(debounced);
  const searching = debounced.length >= 2;
  const waiting = searching && (isLoading || (isFetching && !results.length));

  const pick = (name) => {
    setQuery(name);
    inputRef.current?.focus();
  };

  return (
    <div className="ps">
      <header className="ps-head">
        <div className="ps-title-row">
          <h1 className="ps-title">Players</h1>
          <Link to={paths.compare()} className="ps-compare">
            <ArrowLeftRight size={16} aria-hidden="true" /> Compare two players
          </Link>
        </div>
        <p className="ps-sub">Find any footballer and open their card: club, position and this season&apos;s stats.</p>

        <div className="ps-search" role="search">
          <Search className="ps-search-icon" size={20} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            className="ps-input"
            placeholder="Search by name, e.g. Haaland"
            aria-label="Search players"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
            autoComplete="off"
            spellCheck="false"
          />
          {query && (
            <button type="button" className="ps-clear" onClick={() => pick('')} aria-label="Clear search">
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="ps-try">
          <span className="ps-try-label">Try</span>
          {SUGGESTIONS.map((name) => (
            <button key={name} type="button" className="ps-chip" onClick={() => pick(name)}>{name}</button>
          ))}
        </div>
      </header>

      <section className="ps-results" aria-live="polite" aria-busy={waiting}>
        {!searching && (
          <p className="ps-note">Type at least 2 letters to search.</p>
        )}

        {waiting && (
          <ul className="ps-list" aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => <li key={i} className="ps-skel" />)}
          </ul>
        )}

        {searching && !waiting && error && (
          <p className="ps-note">Search isn&apos;t working right now. Check your connection and try again.</p>
        )}

        {searching && !waiting && !error && results.length === 0 && (
          <p className="ps-note">No footballer called &ldquo;{debounced}&rdquo;. Try another spelling or just the surname.</p>
        )}

        {searching && !waiting && results.length > 0 && (
          <>
            <h2 className="ps-h">{results.length === 1 ? '1 player' : `${results.length} players`}</h2>
            <ul className="ps-list">
              {results.map((p) => (
                <li key={p.id}>
                  <button type="button" className="ps-row" onClick={() => onPlayerSelect(p.id, null, p.leagueSlug)}>
                    <PlayerPhoto name={p.name} src={p.photo} className="ps-photo" size={48} />
                    <span className="ps-info">
                      <span className="ps-name">{p.name}</span>
                      <span className="ps-meta">{[p.team, p.league].filter(Boolean).join(' · ')}</span>
                    </span>
                    <ChevronRight size={18} className="ps-chev" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
