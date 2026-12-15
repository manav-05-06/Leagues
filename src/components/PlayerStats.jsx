import { useId, useState } from 'react';
import Select from './form/Select.jsx';
import { usePlayerStats, useTeamInfos } from '../hooks/usePlayerStats.js';
import { statTiles, sumNumbers, nationalRows } from '../ui/playerCareer.js';
import { fullDay } from '../ui/wikiCareer.js';
import { darkCrest } from '../ui/crest.js';

/**
 * The player card's numbers: one season (every club competition added up,
 * with the breakdown) or all time (by team, season by season, and with the
 * national team). Apps and goals are Wikipedia's, the rest ESPN's. Retired
 * players open on all time. When neither has seasons for the player, the
 * profile's numbers (card.stats) show.
 */
export default function PlayerStats({ card, view, onView, season, onSeason, preferSeason }) {
  const baseId = useId();
  const headingId = `${baseId}-h`;
  const stats = usePlayerStats(card.id, card, { view, season, preferSeason });
  // The longer tables, once asked for (they stay open across views).
  const [open, setOpen] = useState({});

  if (stats.noLog) return <ProfileStats card={card} headingId={headingId} />;

  const tiles = statTiles(stats.numbers, { isKeeper: card.isKeeper, view });
  const title = view === 'career' ? 'All time' : stats.seasonLabel ? `${stats.seasonLabel} season` : 'Season';
  const ready = !stats.isLoading && !stats.isError;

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
          <Select size="sm" value={stats.season || ''} onChange={(e) => onSeason(e.target.value)}>
            {stats.seasons.map((s) => <option key={s.year} value={s.year}>{s.label}</option>)}
          </Select>
        </label>
      )}

      {stats.isLoading && (
        <>
          <div className="pc-stat-grid is-loading" aria-hidden="true">
            {[0, 1, 2].map((i) => <div key={i} className="pc-stat"><span className="pc-skel" /></div>)}
          </div>
        </>
      )}
      {!stats.isLoading && stats.isError && (
        <div className="pc-retry">
          <p className="pc-note">Couldn&apos;t load these numbers.</p>
          <button type="button" className="pc-btn" onClick={stats.refetch}>Try again</button>
        </div>
      )}
      {ready && (tiles.length > 0 ? (
        <dl className="pc-stat-grid">
          {tiles.map((s) => (
            <div key={s.label} className="pc-stat">
              <dd>{s.value}</dd>
              <dt>{s.label}</dt>
            </div>
          ))}
        </dl>
      ) : (
        <p className="pc-note">{view === 'career' ? 'No all-time numbers for this player.' : 'No numbers for this season yet.'}</p>
      ))}

      {ready && stats.moreLoading && <p className="pc-note pc-small" role="status">Adding assists, cards and more…</p>}

      {ready && view === 'season' && stats.rows.length > 0 && (
        <>
          <Competitions rows={stats.rows} isKeeper={card.isKeeper} />
          <Note stats={stats} view={view} />
        </>
      )}

      {ready && view === 'career' && stats.teams.length > 0 && (
        <>
          {/* What all time covers, before the long tables. */}
          <Note stats={stats} view={view} />
          <Career
            stats={stats}
            isKeeper={card.isKeeper}
            currentTeamId={card.retired ? null : String(card.team?.id ?? '')}
            open={open}
            onOpen={(key) => setOpen((o) => ({ ...o, [key]: true }))}
            onPick={(year) => { onSeason(year); onView('season'); }}
          />
        </>
      )}
    </section>
  );
}

const COLS = {
  outfield: [['goals', 'Goals', 'G'], ['assists', 'Assists', 'A']],
  keeper: [['cleanSheets', 'Clean sheets', 'CS'], ['conceded', 'Goals conceded', 'GC']],
};
const text = (n, k) => (n?.[k] == null ? '–' : `${n[k]}${n.floor?.includes(k) ? '+' : ''}`);

/**
 * A table of numbers: apps, then goals and assists (keepers: clean sheets and
 * conceded). Each row is named in the first column, with a second one for
 * `detail` when there are two headings.
 */
function NumbersTable({ caption, titled, heads, rows, total, isKeeper, only = null, className = '' }) {
  const cols = only ? COLS.outfield.filter(([k]) => k === only) : isKeeper ? COLS.keeper : COLS.outfield;
  return (
    <table className={`pc-comps ${className}`}>
      <caption className={titled ? 'pc-h pc-caption' : 'sr-only'}>{caption}</caption>
      <thead>
        <tr>
          {heads.map((h) => <th key={h} scope="col">{h}</th>)}
          <th scope="col"><abbr title="Appearances">Apps</abbr></th>
          {cols.map(([k, label, short]) => <th key={k} scope="col"><abbr title={label}>{short}</abbr></th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <th scope="row">{r.name}</th>
            {heads.length > 1 && <td className="pc-mid">{r.detail}</td>}
            <td>{text(r.numbers, 'apps')}</td>
            {cols.map(([k]) => <td key={k}>{text(r.numbers, k)}</td>)}
          </tr>
        ))}
      </tbody>
      {total && (
        <tfoot>
          <tr>
            <th scope="row" colSpan={heads.length}>{total.name}</th>
            <td>{text(total.numbers, 'apps')}</td>
            {cols.map(([k]) => <td key={k}>{text(total.numbers, k)}</td>)}
          </tr>
        </tfoot>
      )}
    </table>
  );
}

function Team({ name, logo }) {
  return (
    <span className="pc-team">
      {logo
        ? <img src={darkCrest(logo, 40)} alt="" width="18" height="18" loading="lazy" />
        : <span className="pc-crest-blank" aria-hidden="true" />}
      <span>{name || '…'}</span>
    </span>
  );
}

/** Each competition in the season, naming the club when there were two. */
function Competitions({ rows, isKeeper }) {
  const several = rows.length > 1;
  const infos = useTeamInfos(several ? rows.filter((r) => !r.club).map((r) => r.sample) : []);
  const list = rows.flatMap((r) => r.comps.map((c, i) => {
    const club = several ? r.club || infos.get(r.teamId)?.name : '';
    return { key: `${r.club || r.teamId}|${i}`, name: club ? `${c.name} · ${club}` : c.name, numbers: c.numbers };
  })).sort((a, b) => (b.numbers.apps ?? 0) - (a.numbers.apps ?? 0));
  if (list.length < 2) return null;
  return <NumbersTable caption="By competition" heads={['Competition']} rows={list} isKeeper={isKeeper} />;
}

/** All time: each team, then (when asked for) every season and every year with the national team. */
function Career({ stats, isKeeper, currentTeamId, open, onOpen, onPick }) {
  const { teams, rows, crests } = stats;
  const infos = useTeamInfos(teams.filter((t) => !t.name || !crests.get(t.teamId)?.logo).map((t) => t.sample));
  const team = (t) => <Team name={t.club || t.name || infos.get(t.teamId)?.name} logo={crests.get(t.teamId)?.logo || infos.get(t.teamId)?.logo} />;
  const byYear = Boolean(stats.national);
  const national = byYear
    ? stats.national.map((r) => ({ key: `${r.year}|${r.team}`, name: r.year, numbers: r.numbers }))
    : stats.hasNational ? nationalRows(stats.records).map((r) => ({ key: r.url, name: `${r.name} ${r.year}`, numbers: r.numbers })) : [];
  const nationalTitle = byYear ? 'National team, by year' : 'National team, by tournament';
  return (
    <div className="pc-history">
      <NumbersTable
        caption="By team"
        titled
        className="pc-teams"
        heads={['Team', 'Years']}
        isKeeper={isKeeper}
        rows={teams.map((t) => ({
          key: t.name || t.teamId,
          name: team(t),
          detail: t.teamId && t.teamId === currentTeamId ? `${t.from}–now` : t.from === t.to ? t.from : `${t.from}–${t.to}`,
          numbers: t.numbers,
        }))}
        total={teams.length > 1 ? { name: 'Total', numbers: stats.numbers } : null}
      />

      {rows.length > 0 && (open.seasons ? (
        <NumbersTable
          caption="Season by season"
          titled
          className="pc-seasons"
          heads={['Season', 'Team']}
          isKeeper={isKeeper}
          rows={rows.map((r) => ({
            key: `${r.year}|${r.club || r.teamId}`,
            name: (
              <button type="button" className="pc-season-link" onClick={() => onPick(r.year)} aria-label={`Open ${r.label} season`}>
                {r.label}
              </button>
            ),
            detail: team(r),
            numbers: r.numbers,
          }))}
          total={{ name: 'Club total', numbers: sumNumbers(rows.map((r) => r.numbers)) }}
        />
      ) : (
        <button type="button" className="pc-btn pc-history-btn" onClick={() => onOpen('seasons')}>
          Season by season ({stats.seasons.length} {stats.seasons.length === 1 ? 'season' : 'seasons'})
        </button>
      ))}

      {national.length > 0 && (open.national ? (
        <NumbersTable
          caption={nationalTitle}
          titled
          heads={[byYear ? 'Year' : 'Tournament']}
          // Only apps and goals are known by year.
          only={byYear ? 'goals' : null}
          isKeeper={isKeeper}
          rows={national}
          total={{ name: 'Total', numbers: sumNumbers(national.map((r) => r.numbers)) }}
        />
      ) : (
        <button type="button" className="pc-btn pc-history-btn" onClick={() => onOpen('national')}>
          {nationalTitle}
        </button>
      ))}
    </div>
  );
}

/** What the numbers cover, and where they're short. */
function Note({ stats, view }) {
  const { wiki, official } = stats;
  const lines = [];
  if (official) {
    const day = fullDay(wiki.asOf);
    lines.push(view === 'career' ? 'Club and country, friendlies between clubs and youth teams left out.' : 'Club matches. National-team matches are under All time.');
    const source = <>Apps and goals: <a href={wiki.url} target="_blank" rel="noreferrer">Wikipedia</a>{day ? `, up to ${day}` : ''}. The rest: ESPN{stats.numbers?.floor?.length ? ', which is missing some matches, so a + means at least that many' : ''}.</>;
    const spare = sumNumbers(wiki.reserves);
    if (view === 'career' && spare.apps) {
      lines.push(`${[...new Set(wiki.reserves.map((r) => r.club))].join(' and ')} (${spare.apps} apps, ${spare.goals} goals) not counted.`);
    }
    const added = view === 'career' ? [...new Set(stats.rows.filter((r) => stats.extra.has(r.teamId)).map((r) => r.club))] : [];
    if (added.length) lines.push(`${added.join(' and ')} ${added.length > 1 ? 'aren’t' : 'isn’t'} in Wikipedia’s table, so those numbers are ESPN’s and can be short.`);
    if (stats.partial) lines.push('Some of ESPN’s numbers didn’t load.');
    return <p className="pc-note pc-small">{source} {lines.join(' ')}</p>;
  }
  lines.push(view === 'career'
    ? 'Club and country from ESPN, without club friendlies or youth teams. ESPN is missing older matches, so official totals can be higher.'
    : stats.hasNational ? 'Club matches from ESPN. National-team matches are under All time.' : 'Every competition from ESPN, club friendlies left out.');
  if (stats.numbers?.floor?.length) lines.push('A + means at least that many.');
  if (stats.partial) lines.push('Some competitions didn’t load, so these may be short.');
  return (
    <div className="pc-retry">
      <p className="pc-note pc-small">{lines.join(' ')}</p>
      {stats.wikiFailed && <button type="button" className="pc-btn" onClick={stats.refetch}>Load the full record</button>}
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
