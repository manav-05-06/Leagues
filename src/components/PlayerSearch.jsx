import { useState, useEffect, useRef, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, X, ChevronRight, ArrowLeftRight, Award } from 'lucide-react';
import { usePlayerSearch } from '../hooks/useMatches';
import { useAppStore } from '../store.js';
import PlayerPhoto from './PlayerPhoto';
import { paths } from '../routes.js';
import { playerParam } from '../ui/playerCompare.js';
import { rankPlayers, leagueLabel, STARS, LEGENDS } from '../ui/playerSearch.js';
import './PlayerSearch.css';

/**
 * Players page (Terrace style): search ESPN for any footballer, current or
 * retired, and open their card. The search lives in the URL (?q=), so Back
 * and shared links keep it. Before a search: the cards opened lately, and
 * some stars and legends to start from.
 */
export default function PlayerSearch({ onPlayerSelect }) {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(() => params.get('q') || '');
  const [debounced, setDebounced] = useState(() => (params.get('q') || '').trim());
  const inputRef = useRef(null);

  // The search as last put in the URL by this page.
  const written = useRef(params.get('q') || '');
  useEffect(() => {
    const t = setTimeout(() => {
      const q = query.trim();
      setDebounced(q);
      if (q === written.current) return;
      written.current = q;
      // replace: typing isn't a page per letter.
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        if (q) next.set('q', q); else next.delete('q');
        return next;
      }, { replace: true });
    }, 350);
    return () => clearTimeout(t);
  }, [query, setParams]);
  // The URL changed from outside (Back, the Players link): follow it.
  const urlQuery = params.get('q') || '';
  useEffect(() => {
    if (urlQuery === written.current) return;
    written.current = urlQuery;
    setQuery(urlQuery);
    setDebounced(urlQuery.trim());
  }, [urlQuery]);

  // The last answer stays up while the next one loads.
  const { data, isLoading, isFetching, error, isPlaceholderData } = usePlayerSearch(debounced, { placeholderData: (prev) => prev });
  const results = useMemo(() => rankPlayers(data, debounced), [data, debounced]);
  const searching = debounced.length >= 2;
  const waiting = searching && (isLoading || (isFetching && !results.length));

  const open = (p) => onPlayerSelect(p.id, null, p.leagueSlug || 'all');
  const clear = () => {
    setQuery('');
    setDebounced('');
    inputRef.current?.focus();
  };
  const onKeyDown = (e) => {
    // Enter opens the top answer.
    if (e.key === 'Enter' && searching && results[0] && !isPlaceholderData) {
      e.preventDefault();
      open(results[0]);
    }
  };

  return (
    <div className="ps">
      <header className="ps-head">
        <div className="ps-title-row">
          <h1 className="ps-title">Players</h1>
          <div className="ps-links">
            <Link to={paths.ballonDor()} className="ps-compare">
              <Award size={16} aria-hidden="true" /> Ballon d&apos;Or winners
            </Link>
            <Link to={paths.compare()} className="ps-compare">
              <ArrowLeftRight size={16} aria-hidden="true" /> Compare two players
            </Link>
          </div>
        </div>
        <p className="ps-sub">Any footballer, playing or retired: club, position, every season and all-time numbers.</p>

        <div className="ps-search" role="search">
          <Search className="ps-search-icon" size={20} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            className="ps-input"
            placeholder="Search by name, e.g. Haaland or Zidane"
            aria-label="Search players"
            aria-describedby="ps-search-hint"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            autoFocus
            autoComplete="off"
            spellCheck="false"
            enterKeyHint="search"
          />
          {query && (
            <button type="button" className="ps-clear" onClick={clear} aria-label="Clear search">
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>
        <p id="ps-search-hint" className="sr-only">Press Enter to open the top result.</p>
      </header>

      {searching ? (
        <section className="ps-results" aria-live="polite" aria-busy={waiting}>
          {waiting && (
            <ul className="ps-list" aria-hidden="true">
              {Array.from({ length: 6 }, (_, i) => <li key={i} className="ps-skel" />)}
            </ul>
          )}

          {!waiting && error && !results.length && (
            <p className="ps-note">Search isn&apos;t working right now. Check your connection and try again.</p>
          )}

          {!waiting && !error && results.length === 0 && (
            <p className="ps-note">No footballer called &ldquo;{debounced}&rdquo;. Try another spelling or just the surname.</p>
          )}

          {!waiting && results.length > 0 && (
            <>
              <h2 className="ps-h">{results.length === 1 ? '1 player' : `${results.length} players`}</h2>
              <ul className={`ps-list ${isPlaceholderData ? 'is-stale' : ''}`}>
                {results.map((p) => (
                  <ResultRow key={p.id} p={p} onOpen={() => open(p)} />
                ))}
              </ul>
            </>
          )}
        </section>
      ) : (
        <>
          {query.trim().length === 1 && <p className="ps-note">Type one more letter to search.</p>}
          <Recent onOpen={open} />
          <Featured title="Stars" note="Playing now." list={STARS} onOpen={open} />
          <Featured
            title="Legends"
            note="Retired greats, with their seasons and all-time numbers from ESPN's records."
            list={LEGENDS}
            onOpen={open}
            legend
          />
        </>
      )}
    </div>
  );
}

function ResultRow({ p, onOpen }) {
  const meta = [p.team, leagueLabel(p)].filter(Boolean).join(' · ');
  return (
    <li className="ps-item">
      <button type="button" className="ps-row" onClick={onOpen}>
        <PlayerPhoto name={p.name} src={p.photo} className="ps-photo" size={48} />
        <span className="ps-info">
          <span className="ps-name">{p.name}</span>
          {meta && <span className="ps-meta">{meta}</span>}
        </span>
        <ChevronRight size={18} className="ps-chev" aria-hidden="true" />
      </button>
      <Link
        className="ps-row-compare"
        to={paths.compare(playerParam({ id: p.id, leagueSlug: p.leagueSlug }))}
        aria-label={`Compare ${p.name}`}
        title="Compare"
      >
        <ArrowLeftRight size={16} aria-hidden="true" />
      </Link>
    </li>
  );
}

/** The player cards opened lately (anywhere on the site), newest first. */
function Recent({ onOpen }) {
  const recent = useAppStore((s) => s.recentPlayers);
  const clear = useAppStore((s) => s.clearRecentPlayers);
  if (!recent?.length) return null;
  return (
    <section className="ps-section" aria-labelledby="ps-recent-h">
      <div className="ps-section-head">
        <h2 id="ps-recent-h" className="ps-h">Recently viewed</h2>
        <button type="button" className="ps-text-btn" onClick={clear}>Clear</button>
      </div>
      <ul className="ps-list">
        {recent.map((p) => (
          <ResultRow
            key={p.id}
            p={{ ...p, team: [p.pos, p.retired ? 'Retired' : p.team].filter(Boolean).join(' · ') }}
            onOpen={() => onOpen(p)}
          />
        ))}
      </ul>
    </section>
  );
}

/** A row of players to start from; a tap opens the card. */
function Featured({ title, note, list, onOpen, legend = false }) {
  const id = `ps-${title.toLowerCase()}-h`;
  return (
    <section className="ps-section" aria-labelledby={id}>
      <div className="ps-section-head">
        <h2 id={id} className="ps-h">{title}</h2>
        <p className="ps-section-note">{note}</p>
      </div>
      <ul className="ps-tiles">
        {list.map((p) => (
          <li key={p.id}>
            <button type="button" className="ps-tile" onClick={() => onOpen({ id: p.id, leagueSlug: 'all' })}>
              <PlayerPhoto name={p.name} year={p.born} className="ps-tile-photo" size={64} />
              <span className="ps-tile-name">{p.name}</span>
              <span className="ps-tile-meta">{legend ? `${p.country} · Legend` : p.country}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
