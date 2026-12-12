import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, X, Plus, ArrowLeftRight } from 'lucide-react';
import { useAppStore } from '../store.js';
import { usePlayerProfile, usePlayerSearch } from '../hooks/useMatches';
import { usePlayerStats } from '../hooks/usePlayerStats.js';
import { useDocumentHead } from '../hooks/useDocumentHead';
import { playerCard, birthYear } from '../ui/playerCard.js';
import { playerNumbers, compareRows, shareOf, playerParam, parsePlayerParam } from '../ui/playerCompare.js';
import { paths } from '../routes.js';
import PlayerPhoto from '../components/PlayerPhoto';
import './ComparePage.css';

// Who to look up: null while the profile loads, nobody when it failed.
const personOf = (q, card) => card || (q.isLoading ? null : {});
const PAGE = { kind: 'static', page: 'compare' };

/**
 * Two players side by side, for a season each (every competition added up)
 * or all time: goals, assists, shots, cards (or clean sheets, saves and goals
 * conceded for two goalkeepers). Retired players work too. Everything lives
 * in the URL (?a=&b=&as=&bs=&view=career), so a comparison can be shared.
 */
export default function ComparePage({ onPlayerSelect }) {
  const [params, setParams] = useSearchParams();
  const season = useAppStore((s) => s.selectedSeason);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  useEffect(() => { setActiveTab('players'); }, [setActiveTab]);
  useDocumentHead(PAGE);

  const a = parsePlayerParam(params.get('a'));
  const b = parsePlayerParam(params.get('b'));
  const view = params.get('view') === 'career' ? 'career' : 'season';
  const perGame = params.get('per') === 'game';
  const [picking, setPicking] = useState(() => (!a ? 'a' : !b ? 'b' : null));

  const qa = usePlayerProfile(a?.id, a?.teamId, a?.leagueSlug || 'eng.1', season);
  const qb = usePlayerProfile(b?.id, b?.teamId, b?.leagueSlug || 'eng.1', season);
  const cardA = useMemo(() => playerCard(qa.data?.profile, qa.data?.seasonStats, season), [qa.data, season]);
  const cardB = useMemo(() => playerCard(qb.data?.profile, qb.data?.seasonStats, season), [qb.data, season]);
  const sa = usePlayerStats(a?.id, personOf(qa, cardA), { view, season: params.get('as'), preferSeason: season });
  const sb = usePlayerStats(b?.id, personOf(qb, cardB), { view, season: params.get('bs'), preferSeason: season });

  const setParam = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };
  // A new player starts on the season being browsed (or their latest).
  const setSlot = (slot, value) => setParam({ [slot]: value, [`${slot}s`]: null });
  const setView = (v) => setParam({ view: v === 'career' ? 'career' : null });
  const choose = (slot, p) => {
    setSlot(slot, playerParam(p));
    const other = slot === 'a' ? b : a;
    setPicking(other ? null : slot === 'a' ? 'b' : 'a');
  };
  const swap = () => {
    const next = new URLSearchParams(params);
    for (const [x, y] of [['a', 'b'], ['as', 'bs']]) {
      const vx = params.get(x);
      const vy = params.get(y);
      if (vy) next.set(x, vy); else next.delete(x);
      if (vx) next.set(y, vx); else next.delete(y);
    }
    setParams(next, { replace: true });
  };

  const keepers = Boolean(cardA?.isKeeper && cardB?.isKeeper);
  const mixed = Boolean(cardA && cardB && cardA.isKeeper !== cardB.isKeeper);
  // No season log from ESPN: the profile's numbers for the season being browsed.
  const numbersOf = (q, st) => {
    if (!q.data) return null;
    if (view === 'season' && st.noLog) return playerNumbers(q.data.profile, q.data.seasonStats);
    return st.numbers;
  };
  const na = numbersOf(qa, sa);
  const nb = numbersOf(qb, sb);
  const allRows = compareRows(na, nb, { keepers, perGame });
  const loadingNumbers = (Boolean(a) && sa.isLoading) || (Boolean(b) && sb.isLoading);
  // Apps and goals come first; the rest waits until both have it, as a dash would read as "none".
  const moreLoading = (Boolean(a) && sa.moreLoading) || (Boolean(b) && sb.moreLoading);
  const rows = moreLoading && a && b ? allRows.filter((r) => r.a != null && r.b != null) : allRows;
  const failedNumbers = (Boolean(a) && sa.isError) || (Boolean(b) && sb.isError);
  const labelOf = (st) => (view === 'season' && !st.noLog ? st.seasonLabel : null);
  const tableTitle = view === 'career'
    ? 'All time'
    : [...new Set([cardA && labelOf(sa), cardB && labelOf(sb)].filter(Boolean))].join(' vs ') || 'This season';
  const both = Boolean(cardA && cardB);
  const wins = { a: rows.filter((r) => r.better === 'a').length, b: rows.filter((r) => r.better === 'b').length };

  return (
    <div className="content-layout">
      <div className="cmp">
        <header className="cmp-head">
          <p className="cmp-crumb"><Link to={paths.players()}>Players</Link></p>
          <h1 className="cmp-title">Compare players</h1>
          <p className="cmp-sub">Any season, or all time, side by side.</p>
          <div className="cmp-seg" role="group" aria-label="Compare numbers for">
            <button type="button" aria-pressed={view === 'season'} onClick={() => setView('season')}>Season</button>
            <button type="button" aria-pressed={view === 'career'} onClick={() => setView('career')}>All time</button>
          </div>
        </header>

        <div className="cmp-pair">
          <Slot
            side="a"
            card={cardA}
            year={birthYear(qa.data?.profile)}
            loading={Boolean(a) && qa.isLoading}
            failed={Boolean(a) && !qa.isLoading && (qa.error || !cardA)}
            active={picking === 'a'}
            onPick={() => setPicking('a')}
            onRemove={() => { setSlot('a', null); setPicking('a'); }}
            stats={view === 'season' ? sa : null}
            onSeason={(y) => setParam({ as: y })}
            onOpen={cardA && onPlayerSelect ? () => onPlayerSelect({ id: cardA.id, teamId: cardA.team?.id, leagueSlug: a?.leagueSlug }) : null}
          />
          <button type="button" className="cmp-swap" onClick={swap} disabled={!a && !b} aria-label="Swap players">
            <ArrowLeftRight size={18} aria-hidden="true" />
          </button>
          <Slot
            side="b"
            card={cardB}
            year={birthYear(qb.data?.profile)}
            loading={Boolean(b) && qb.isLoading}
            failed={Boolean(b) && !qb.isLoading && (qb.error || !cardB)}
            active={picking === 'b'}
            onPick={() => setPicking('b')}
            onRemove={() => { setSlot('b', null); setPicking('b'); }}
            stats={view === 'season' ? sb : null}
            onSeason={(y) => setParam({ bs: y })}
            onOpen={cardB && onPlayerSelect ? () => onPlayerSelect({ id: cardB.id, teamId: cardB.team?.id, leagueSlug: b?.leagueSlug }) : null}
          />
        </div>

        {picking && (
          <Picker
            key={picking}
            label={picking === 'a' ? 'first' : 'second'}
            exclude={[a?.id, b?.id]}
            onChoose={(p) => choose(picking, p)}
            onCancel={(a && b) ? () => setPicking(null) : null}
          />
        )}

        {/* Nothing until both are in: a dash would read as "none" while one is loading. */}
        {(loadingNumbers || rows.length === 0) && (cardA || cardB) && (
          <div className="cmp-table" aria-live="polite" aria-busy={loadingNumbers}>
            {loadingNumbers
              ? (
                <>
                  <ul className="cmp-rows" aria-hidden="true">{[0, 1, 2].map((i) => <li key={i} className="cmp-skel is-row" />)}</ul>
                </>
              )
              : <p className="cmp-note">{failedNumbers ? 'Couldn\u2019t load the numbers. Try again in a moment.' : view === 'career' ? 'No all-time numbers for these players.' : 'No numbers for this season.'}</p>}
          </div>
        )}

        {!loadingNumbers && rows.length > 0 && (
          <section className="cmp-table" aria-labelledby="cmp-stats-h">
            <div className="cmp-table-head">
              <h2 id="cmp-stats-h" className="cmp-h">{keepers ? `Goalkeeping · ${tableTitle}` : tableTitle}</h2>
              <div className="cmp-seg is-small" role="group" aria-label="Show">
                <button type="button" aria-pressed={!perGame} onClick={() => setParam({ per: null })}>Totals</button>
                <button type="button" aria-pressed={perGame} onClick={() => setParam({ per: 'game' })}>Per game</button>
              </div>
            </div>
            {both && (wins.a || wins.b) ? (
              <p className="cmp-tally">
                Better in: {cardA.last || cardA.name} <b className="is-a">{wins.a}</b>
                {' · '}
                {cardB.last || cardB.name} <b className="is-b">{wins.b}</b>
              </p>
            ) : null}
            {mixed && <p className="cmp-note">One of these is a goalkeeper, so shooting numbers say little about them.</p>}
            <ol className="cmp-rows">
              {rows.map((r) => {
                const share = shareOf(r);
                return (
                  <li key={r.key} className="cmp-row">
                    <span className={`cmp-v is-a ${r.better === 'a' ? 'is-better' : ''}`}>{r.aText}</span>
                    <span className="cmp-l">{r.label}</span>
                    <span className={`cmp-v is-b ${r.better === 'b' ? 'is-better' : ''}`}>{r.bText}</span>
                    {both && r.a != null && r.b != null && (
                      <span className="cmp-bar" aria-hidden="true">
                        <span className="is-a" style={{ width: `${share}%` }} />
                        <span className="is-b" style={{ width: `${100 - share}%` }} />
                      </span>
                    )}
                    {r.better && (
                      <span className="sr-only">
                        {(r.better === 'a' ? cardA : cardB)?.name} is better.
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
            {moreLoading && <p className="cmp-note" role="status">Adding assists, shots and cards…</p>}
            <p className="cmp-note">
              {view === 'career' ? 'Club and country, without club friendlies or youth teams.' : 'Every club competition in the season, friendlies left out.'}
              {' '}<Sources players={[a && cardA && { st: sa, card: cardA }, b && cardB && { st: sb, card: cardB }].filter(Boolean)} />
              {rows.some((r) => /\+/.test(r.aText + r.bText)) && ' A + means at least that many: ESPN is missing some matches.'}
              {perGame && ' Per game divides each count by the matches it is known for.'}
              {' '}The better number is highlighted; for cards and goals conceded, fewer is better.
            </p>
          </section>
        )}
      </div>
    </div>
  );
}

/** Where the numbers come from, linking each player's article. */
function Sources({ players }) {
  const cited = players.filter(({ st }) => st.official).map(({ st, card }) => ({ url: st.wiki.url, name: card.name }));
  if (!cited.length) return 'The numbers are ESPN\u2019s, which is missing older matches.';
  return (
    <>
      Apps and goals: Wikipedia ({cited.map((c, i) => <span key={c.url}>{i > 0 && ', '}<a href={c.url} target="_blank" rel="noreferrer">{c.name}</a></span>)}).
      {' '}The rest: ESPN.{cited.length < players.length && ' Where there\u2019s no Wikipedia table, everything is ESPN\u2019s and can be short.'}
    </>
  );
}

function Slot({ side, card, year, loading, failed, active, onPick, onRemove, onOpen, stats, onSeason }) {
  if (loading) {
    return (
      <div className={`cmp-slot is-${side}`} aria-busy="true">
        <span className="cmp-skel cmp-skel-photo" />
        <span className="cmp-skel" />
        <span className="cmp-skel is-short" />
      </div>
    );
  }
  if (!card) {
    return (
      <div className={`cmp-slot is-${side} is-empty`}>
        {failed && <p className="cmp-slot-err">Couldn&apos;t load that player.</p>}
        <button type="button" className={`cmp-add ${active ? 'is-active' : ''}`} onClick={onPick} aria-pressed={active}>
          <Plus size={22} aria-hidden="true" />
          <span>{active ? 'Search below' : 'Add a player'}</span>
        </button>
      </div>
    );
  }
  return (
    <div className={`cmp-slot is-${side}`}>
      <button type="button" className="cmp-remove" onClick={onRemove} aria-label={`Remove ${card.name}`}>
        <X size={16} aria-hidden="true" />
      </button>
      <PlayerPhoto name={card.name} src={card.photo} year={year} className="cmp-photo" size={72} />
      {onOpen
        ? <button type="button" className="cmp-name" onClick={onOpen}>{card.name}</button>
        : <span className="cmp-name">{card.name}</span>}
      <span className="cmp-meta">
        {[card.posShort || card.position, card.retired ? 'Retired' : card.age && `${card.age} yrs`].filter(Boolean).join(' · ')}
      </span>
      {card.team && (
        <Link to={paths.team({ id: card.team.id, name: card.team.name })} className="cmp-club">
          {card.team.logo && <img src={card.team.logo} alt="" width="18" height="18" />}
          <span>{card.team.name}</span>
        </Link>
      )}
      {stats?.seasons.length > 0 && (
        <label className="cmp-season">
          <span className="sr-only">{card.name}&apos;s season</span>
          <select value={stats.season || ''} onChange={(e) => onSeason(e.target.value)}>
            {stats.seasons.map((s) => <option key={s.year} value={s.year}>{s.label}</option>)}
          </select>
        </label>
      )}
      <button type="button" className={`cmp-change ${active ? 'is-active' : ''}`} onClick={onPick}>Change</button>
    </div>
  );
}

function Picker({ label, exclude, onChoose, onCancel }) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const inputRef = useRef(null);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => { inputRef.current?.focus({ preventScroll: true }); }, []);
  const { data = [], isLoading, isFetching, error } = usePlayerSearch(debounced);
  const results = data.filter((p) => !exclude.includes(p.id));
  const searching = debounced.length >= 2;
  const waiting = searching && (isLoading || (isFetching && !results.length));

  return (
    <section className="cmp-pick" aria-label={`Choose the ${label} player`}>
      <div className="cmp-search" role="search">
        <Search size={18} className="cmp-search-icon" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          className="cmp-input"
          placeholder={`Search for the ${label} player`}
          aria-label={`Search for the ${label} player`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoComplete="off"
          spellCheck="false"
        />
        {onCancel && <button type="button" className="cmp-cancel" onClick={onCancel}>Cancel</button>}
      </div>
      <div aria-live="polite" aria-busy={waiting}>
        {!searching && <p className="cmp-hint">Type at least 2 letters.</p>}
        {waiting && <ul className="cmp-results" aria-hidden="true">{[0, 1, 2].map((i) => <li key={i} className="cmp-skel is-row" />)}</ul>}
        {searching && !waiting && error && <p className="cmp-hint">Search isn&apos;t working right now. Try again in a moment.</p>}
        {searching && !waiting && !error && results.length === 0 && <p className="cmp-hint">No footballer called &ldquo;{debounced}&rdquo;.</p>}
        {searching && !waiting && results.length > 0 && (
          <ul className="cmp-results">
            {results.slice(0, 8).map((p) => (
              <li key={p.id}>
                <button type="button" className="cmp-result" onClick={() => onChoose({ id: p.id, leagueSlug: p.leagueSlug })}>
                  <PlayerPhoto name={p.name} src={p.photo} size={36} className="cmp-result-photo" />
                  <span className="cmp-result-info">
                    <span className="cmp-result-name">{p.name}</span>
                    <span className="cmp-result-meta">{[p.team, p.league].filter(Boolean).join(' · ')}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
