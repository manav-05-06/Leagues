import { useId, useState } from 'react';
import { usePlayerStats, usePlayerHistory } from '../hooks/usePlayerStats.js';
import { statTiles, historyTotals } from '../ui/playerCareer.js';
import { darkCrest } from '../ui/crest.js';

/**
 * The player card's numbers: one season (every competition added up, with
 * the breakdown) or all time. Retired players open on all time. When ESPN
 * has no season log for the player, the profile's numbers (card.stats) show.
 */
export default function PlayerStats({ card, view, onView, season, onSeason, preferSeason }) {
  const baseId = useId();
  const headingId = `${baseId}-h`;
  const stats = usePlayerStats(card.id, { view, season, preferSeason });
  // The season-by-season table, once asked for (it stays open across views).
  const [showHistory, setShowHistory] = useState(false);

  if (stats.noLog) return <ProfileStats card={card} headingId={headingId} />;

  const tiles = statTiles(stats.numbers, { isKeeper: card.isKeeper, view });
  const title = view === 'career' ? 'All time' : stats.seasonLabel ? `${stats.seasonLabel} season` : 'Season';

  return (
    <section className="pc-stats" aria-labelledby={headingId} aria-busy={stats.isLoading}>
      <div className="pc-stats-top">
        <h3 id={headingId} className="pc-h">{title}</h3>
        <div className="pc-seg" role="group" aria-label="Show numbers for">
          <button type="button" aria-pressed={view === 'season'} onClick={() => onView('season')}>Season</button>
          <button type="button" aria-pressed={view === 'career'} onClick={() => onView('career')}>All time</button>
        </div>
      </div>

      {view === 'season' && stats.seasons.length > 1 && (
        <label className="pc-season">
          <span>Season</span>
          <select value={stats.season || ''} onChange={(e) => onSeason(e.target.value)}>
            {stats.seasons.map((s) => <option key={s.year} value={s.year}>{s.label}</option>)}
          </select>
        </label>
      )}

      {stats.isLoading && (
        <div className="pc-stat-grid is-loading" aria-hidden="true">
          {[0, 1, 2].map((i) => <div key={i} className="pc-stat"><span className="pc-skel" /></div>)}
        </div>
      )}
      {!stats.isLoading && stats.isError && (
        <div className="pc-retry">
          <p className="pc-note">Couldn&apos;t load these numbers.</p>
          <button type="button" className="pc-btn" onClick={stats.refetch}>Try again</button>
        </div>
      )}
      {!stats.isLoading && !stats.isError && (tiles.length > 0 ? (
        <dl className="pc-stat-grid">
          {tiles.map((s) => (
            <div key={s.label} className="pc-stat">
              <dd>{s.value}</dd>
              <dt>{s.label}</dt>
            </div>
          ))}
        </dl>
      ) : (
        <p className="pc-note">{view === 'career' ? 'No all-time numbers from ESPN for this player.' : 'No numbers from ESPN for this season yet.'}</p>
      ))}

      {!stats.isLoading && view === 'season' && stats.competitions.length > 1 && (
        <Competitions list={stats.competitions} isKeeper={card.isKeeper} />
      )}

      {!stats.isLoading && !stats.isError && <Note stats={stats} view={view} isKeeper={card.isKeeper} />}

      {view === 'career' && stats.seasons.length > 0 && (
        <CareerHistory
          id={card.id}
          name={card.name}
          seasons={stats.seasons}
          isKeeper={card.isKeeper}
          open={showHistory}
          onOpen={() => setShowHistory(true)}
          onPick={(year) => { onSeason(year); onView('season'); }}
        />
      )}
    </section>
  );
}

const dash = (v) => (v == null ? '–' : v);

/** Each competition in the season: apps, goals, assists (keepers: clean sheets, conceded). */
function Competitions({ list, isKeeper }) {
  const cols = isKeeper
    ? [['cleanSheets', 'Clean sheets', 'CS'], ['conceded', 'Goals conceded', 'GC']]
    : [['goals', 'Goals', 'G'], ['assists', 'Assists', 'A']];
  // Friendlies are filed by calendar year, so a season can have two lots.
  const count = {};
  list.forEach((c) => { count[c.name] = (count[c.name] || 0) + 1; });
  return (
    <table className="pc-comps">
      <caption className="sr-only">By competition</caption>
      <thead>
        <tr>
          <th scope="col">Competition</th>
          <th scope="col"><abbr title="Appearances">Apps</abbr></th>
          {cols.map(([k, label, short]) => <th key={k} scope="col"><abbr title={label}>{short}</abbr></th>)}
        </tr>
      </thead>
      <tbody>
        {list.map((c) => (
          <tr key={c.url}>
            <th scope="row">{count[c.name] > 1 ? `${c.name} ${c.year}` : c.name}</th>
            <td>{dash(c.numbers.apps)}</td>
            {cols.map(([k]) => <td key={k}>{dash(c.numbers[k])}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Note({ stats, view, isKeeper }) {
  if (view === 'career') {
    if (!stats.numbers) return null;
    const missing = (isKeeper ? [['saves', 'saves'], ['conceded', 'goals conceded']] : [['assists', 'assists'], ['shots', 'shots']])
      .filter(([k]) => stats.numbers[k] == null)
      .map(([, label]) => label);
    const span = stats.span ? `, ${stats.span.from}–${stats.span.to}` : '';
    return (
      <p className="pc-note pc-small">
        Every competition in ESPN&apos;s records{span}.
        {missing.length > 0 && ` ESPN keeps no all-time ${missing.join(' or ')}: the seasons below add them up.`}
      </p>
    );
  }
  if (stats.partial) return <p className="pc-note pc-small">Some competitions didn&apos;t load, so these may be short.</p>;
  if (stats.numbers?.floor?.length) {
    return <p className="pc-note pc-small">Every competition added up, club friendlies left out. A + means some of them have no record of it, so it&apos;s at least that.</p>;
  }
  if (stats.competitions.length > 1) return <p className="pc-note pc-small">Every competition added up, club friendlies left out. A summer World Cup or Euro counts in the season it ends.</p>;
  return null;
}

const seasonCell = (n, k) => (n?.[k] == null ? '–' : `${n[k]}${n.floor?.includes(k) ? '+' : ''}`);
const cell = (t) => (t.value == null ? '–' : `${t.value}${t.plus ? '+' : ''}`);

/**
 * Every season in ESPN's records: who for, apps, goals, assists (keepers:
 * clean sheets, conceded), and the seasons added up. A season opens it.
 */
function CareerHistory({ id, name, seasons, isKeeper, open, onOpen, onPick }) {
  const h = usePlayerHistory(id, seasons, open);
  const cols = isKeeper
    ? [['cleanSheets', 'Clean sheets', 'CS'], ['conceded', 'Goals conceded', 'GC']]
    : [['goals', 'Goals', 'G'], ['assists', 'Assists', 'A']];

  if (!open) {
    return (
      <button type="button" className="pc-btn pc-history-btn" onClick={onOpen}>
        Season by season ({seasons.length} {seasons.length === 1 ? 'season' : 'seasons'})
      </button>
    );
  }
  if (h.isLoading) {
    return (
      <div className="pc-history" aria-busy="true">
        <span className="sr-only">Loading {name}&apos;s seasons…</span>
        {seasons.slice(0, 6).map((s) => <span key={s.year} className="pc-skel pc-skel-row" />)}
      </div>
    );
  }
  if (h.isError || !h.rows) {
    return (
      <div className="pc-retry">
        <p className="pc-note">Couldn&apos;t load the seasons.</p>
        <button type="button" className="pc-btn" onClick={() => h.refetch()}>Try again</button>
      </div>
    );
  }
  const totals = historyTotals(h.rows.filter((r) => r.numbers).map((r) => r.numbers));
  const partial = h.rows.some((r) => r.failed);
  return (
    <div className="pc-history">
      <table className="pc-comps pc-seasons">
        <caption className="pc-h pc-caption">Season by season</caption>
        <thead>
          <tr>
            <th scope="col">Season</th>
            <th scope="col">Team</th>
            <th scope="col"><abbr title="Appearances">Apps</abbr></th>
            {cols.map(([k, label, short]) => <th key={k} scope="col"><abbr title={label}>{short}</abbr></th>)}
          </tr>
        </thead>
        <tbody>
          {h.rows.map((r) => (
            <tr key={r.year}>
              <th scope="row">
                <button type="button" className="pc-season-link" onClick={() => onPick(r.year)} aria-label={`Open ${r.label} season`}>
                  {r.label}
                </button>
              </th>
              <td className="pc-team-cell">
                {r.teams.map((t) => (
                  <span key={t.id} className="pc-team">
                    {t.logo ? <img src={darkCrest(t.logo, 40)} alt="" width="18" height="18" loading="lazy" /> : null}
                    <span>{t.name}</span>
                  </span>
                ))}
              </td>
              <td>{r.failed ? '?' : seasonCell(r.numbers, 'apps')}</td>
              {cols.map(([k]) => <td key={k}>{r.failed ? '?' : seasonCell(r.numbers, k)}</td>)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={2}>Total</th>
            <td>{cell(totals.apps)}</td>
            {cols.map(([k]) => <td key={k}>{cell(totals[k])}</td>)}
          </tr>
        </tfoot>
      </table>
      <p className="pc-note pc-small">
        Added up from each season, club friendlies left out, so the totals can differ from ESPN&apos;s all-time numbers.
        {Object.values(totals).some((t) => t.plus) && ' A + means some seasons have no record of it.'}
        {partial && ' Seasons marked ? didn\u2019t load.'}
      </p>
    </div>
  );
}

/** No season log from ESPN: the numbers that came with the profile. */
function ProfileStats({ card, headingId }) {
  return (
    <section className="pc-stats" aria-labelledby={headingId}>
      <h3 id={headingId} className="pc-h">{card.statsTitle}</h3>
      {card.stats.length > 0 ? (
        <dl className="pc-stat-grid">
          {card.stats.map((s) => (
            <div key={s.label} className="pc-stat">
              <dd>{s.value}</dd>
              <dt>{s.label}</dt>
            </div>
          ))}
        </dl>
      ) : (
        <p className="pc-note">No stats from ESPN for this season yet.</p>
      )}
    </section>
  );
}
