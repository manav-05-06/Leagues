import { useState } from 'react';
import { useLeagueLeaders, useLeagueExtraLeaders } from '../hooks/useMatches';
import { CORE_CATEGORIES, perGame } from '../ui/leagueStats.js';
import { seasonLabel } from '../ui/leagueTable.js';

/**
 * League player stats: top scorers, assists and goal contributions (top 10,
 * up to 20 on request), then shots on target, saves and cards (top 5).
 * Tapping a player opens their player card.
 */
export default function LeagueStats({ slug, season, name, onPlayerSelect }) {
  const { data, isLoading, error, refetch, isFetching } = useLeagueLeaders(slug, season);
  const extra = useLeagueExtraLeaders(slug, season);

  const open = onPlayerSelect
    ? (row) => onPlayerSelect({ id: row.id, teamId: row.team?.id, leagueSlug: slug })
    : null;

  if (isLoading) {
    return (
      <div className="ls-grid" aria-busy="true">
        <span className="sr-only">Loading player stats…</span>
        {[0, 1, 2].map((i) => (
          <div key={i} className="lt-card ls-card">
            {Array.from({ length: 6 }, (_, j) => <div key={j} className="lt-skel" />)}
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="lt-empty">
        <p>Couldn&apos;t load player stats. Check your connection and try again.</p>
        <button type="button" className="lt-btn" onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? 'Trying…' : 'Try again'}
        </button>
      </div>
    );
  }

  if (!data?.goals?.length && !data?.assists?.length) {
    return (
      <div className="lt-empty">
        <p>No player stats for {name} in {seasonLabel(season)} yet.</p>
      </div>
    );
  }

  const extraCats = CORE_CATEGORIES.filter((c) => extra.data?.[c.key]?.length);

  return (
    <div className="ls">
      <div className="ls-grid">
        <Board
          title="Top scorers"
          unit="goals"
          rows={data.goals}
          onOpen={open}
          detail={(r) => {
            const pg = perGame(r.value, r.apps);
            return [apps(r.apps), pg ? `${pg} a game` : ''].filter(Boolean).join(' · ');
          }}
        />
        <Board
          title="Assists"
          unit="assists"
          rows={data.assists}
          onOpen={open}
          detail={(r) => apps(r.apps)}
        />
        <Board
          title="Goals + assists"
          unit="G+A"
          rows={data.contributions}
          onOpen={open}
          detail={(r) => `${r.goals} G · ${r.assists} A`}
        />
      </div>

      {extra.isLoading && (
        <div className="ls-grid is-small" aria-busy="true">
          <span className="sr-only">Loading more stats…</span>
          {CORE_CATEGORIES.map((c) => (
            <div key={c.key} className="lt-card ls-card">
              {Array.from({ length: 4 }, (_, j) => <div key={j} className="lt-skel" />)}
            </div>
          ))}
        </div>
      )}

      {extraCats.length > 0 && (
        <div className="ls-grid is-small">
          {extraCats.map((c) => (
            <Board key={c.key} title={c.label} unit={c.unit} rows={extra.data[c.key]} onOpen={open} limit={5} small />
          ))}
        </div>
      )}

      <p className="ls-note">
        Stats from ESPN for {name}, {seasonLabel(season)}. Players level on the same number share a place.
      </p>
    </div>
  );
}

const apps = (n) => (n ? `${n} ${n === 1 ? 'app' : 'apps'}` : '');

function Board({ title, unit, rows, onOpen, detail, limit = 10, small = false }) {
  const [expanded, setExpanded] = useState(false);
  const max = small ? limit : expanded ? 20 : limit;
  const shown = rows.slice(0, max);
  const id = `ls-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`;

  return (
    <section className={`lt-card ls-card ${small ? 'is-small' : ''}`} aria-labelledby={id}>
      <h2 id={id} className="ls-h">{title}</h2>
      {shown.length === 0 ? (
        <p className="ls-empty">No one yet.</p>
      ) : (
        <ol className="ls-list">
          {shown.map((r, i) => {
            const body = (
              <>
                <span className="ls-rank" aria-label={r.tied ? `Joint ${r.rank}` : `Rank ${r.rank}`}>
                  {r.tied && i > 0 && shown[i - 1].rank === r.rank ? '' : r.rank}
                </span>
                {r.team?.logo
                  ? <img className="ls-crest" src={r.team.logo} alt="" width="24" height="24" loading="lazy" />
                  : <span className="ls-crest is-blank" aria-hidden="true" />}
                <span className="ls-who">
                  <span className="ls-name">{r.name}</span>
                  <span className="ls-sub">
                    {r.team?.name}
                    {detail && detail(r) ? <span className="ls-detail"> · {detail(r)}</span> : null}
                  </span>
                </span>
                <span className="ls-value">
                  {r.value}
                  <span className="sr-only"> {unit}</span>
                </span>
              </>
            );
            return (
              <li key={r.id} className={i === 0 && !r.tied ? 'is-first' : undefined}>
                {onOpen ? (
                  <button type="button" className="ls-row" onClick={() => onOpen(r)}>{body}</button>
                ) : (
                  <div className="ls-row">{body}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {!small && rows.length > limit && (
        <button type="button" className="ls-more" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
          {expanded ? 'Show top 10' : `Show top ${Math.min(20, rows.length)}`}
        </button>
      )}
    </section>
  );
}
