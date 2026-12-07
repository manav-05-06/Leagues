import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { useAppStore } from '../store';
import { useStandings } from '../hooks/useMatches';
import { ALL_LEAGUES } from '../constants/leagues';
import { paths } from '../routes.js';
import { tableZones, zoneTone, signed, seasonLabel, gamesPlayed, seasonGlance } from '../ui/leagueTable.js';
import LeagueStats from './LeagueStats.jsx';
import './LeagueTable.css';

const SEASONS = ['2026', '2025', '2024', '2023', '2022'];

/**
 * League page (Terrace style): the table (one per group for tournaments), or
 * player stats with ?view=stats.
 */
export default function LeagueTable({ onPlayerSelect }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const view = searchParams.get('view') === 'stats' ? 'stats' : 'table';
  const setView = (v) => {
    const next = new URLSearchParams(searchParams);
    if (v === 'stats') next.set('view', 'stats'); else next.delete('view');
    setSearchParams(next, { replace: true });
  };
  const selectedLeague = useAppStore((s) => s.selectedLeague);
  const selectedSeason = useAppStore((s) => s.selectedSeason);
  const setSelectedSeason = useAppStore((s) => s.setSelectedSeason);
  const slug = selectedLeague === 'all' ? 'eng.1' : selectedLeague;

  const { data, isLoading, error, refetch, isFetching } = useStandings(slug, selectedSeason);
  const league = ALL_LEAGUES.find((l) => l.id === slug);
  const groups = useMemo(() => (data?.groups || []).filter((g) => g.entries?.length), [data]);
  const zones = useMemo(() => tableZones(groups), [groups]);
  const played = gamesPlayed(groups);
  const isGroups = groups.length > 1;
  const glance = useMemo(() => (groups.length === 1 ? seasonGlance(groups[0].entries) : []), [groups]);

  const name = league?.name || data?.leagueName || 'League table';

  return (
    <div className="lt">
      <header className="lt-head">
        <div className="lt-crest">
          {league?.logo ? <img src={league.logo} alt="" width="56" height="56" /> : null}
        </div>
        <div className="lt-id">
          <h1 className="lt-name">{name}</h1>
          <p className="lt-sub">
            {seasonLabel(selectedSeason)} {view === 'stats' ? 'player stats' : 'table'}
            {view === 'table' && played > 0 && <> · {played} {played === 1 ? 'game' : 'games'} played</>}
          </p>
        </div>
        <div className="lt-controls">
          <label className="lt-field">
            <span className="sr-only">Competition</span>
            <select
              value={slug}
              onChange={(e) => navigate(paths.table(e.target.value) + (view === 'stats' ? '?view=stats' : ''))}
              className="lt-select"
            >
              {ALL_LEAGUES.filter((l) => l.id !== 'all').map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
          </label>
          <label className="lt-field">
            <span className="sr-only">Season</span>
            <select value={selectedSeason} onChange={(e) => setSelectedSeason(e.target.value)} className="lt-select">
              {SEASONS.map((s) => <option key={s} value={s}>{seasonLabel(s)}</option>)}
            </select>
          </label>
          <Link to={paths.league(slug)} className="lt-btn">
            <CalendarDays size={16} aria-hidden="true" /> Fixtures
          </Link>
        </div>
      </header>

      <div className="lt-views" role="group" aria-label="Show">
        <button type="button" className="lt-view" aria-pressed={view === 'table'} onClick={() => setView('table')}>Table</button>
        <button type="button" className="lt-view" aria-pressed={view === 'stats'} onClick={() => setView('stats')}>Player stats</button>
      </div>

      {view === 'stats' && (
        <LeagueStats slug={slug} season={selectedSeason} name={name} onPlayerSelect={onPlayerSelect} />
      )}

      {view === 'table' && isLoading && (
        <div className="lt-card" aria-busy="true">
          <span className="sr-only">Loading table…</span>
          {Array.from({ length: 8 }, (_, i) => <div key={i} className="lt-skel" />)}
        </div>
      )}

      {view === 'table' && !isLoading && error && (
        <div className="lt-empty">
          <p>Couldn&apos;t load this table. Check your connection and try again.</p>
          <button type="button" className="lt-btn" onClick={() => refetch()} disabled={isFetching}>
            {isFetching ? 'Trying…' : 'Try again'}
          </button>
        </div>
      )}

      {view === 'table' && !isLoading && !error && groups.length === 0 && (
        <div className="lt-empty">
          <p>No table for {name} in {seasonLabel(selectedSeason)}. Knockout cups don&apos;t have one.</p>
          <Link to={paths.league(slug)} className="lt-btn">See fixtures and results</Link>
        </div>
      )}

      {view === 'table' && !isLoading && !error && groups.length > 0 && (
        <div className={`lt-body ${glance.length ? 'has-aside' : ''}`}>
          <div className={isGroups ? 'lt-groups' : 'lt-main'}>
            {groups.map((g) => (
              <section key={g.groupName} className="lt-card" aria-label={isGroups ? g.groupName : `${name} table`}>
                {isGroups && <h2 className="lt-group-h">{g.groupName}</h2>}
                <Table entries={g.entries} zones={zones} compact={isGroups} />
              </section>
            ))}
          </div>

          <aside className="lt-aside" aria-label="Season at a glance">
            {glance.length > 0 && (
              <section className="lt-glance">
                <h2 className="lt-aside-h">Season at a glance</h2>
                <ul className="lt-glance-list">
                  {glance.map((g) => (
                    <li key={g.key} className="lt-glance-item">
                      <span className="lt-glance-label">{g.label}</span>
                      <Link to={paths.team({ id: g.team.id, name: g.team.name })} className="lt-glance-team">
                        {g.team.logo
                          ? <img src={g.team.logo} alt="" width="28" height="28" loading="lazy" />
                          : <span className="lt-team-blank" aria-hidden="true" />}
                        <span className="lt-glance-name">{g.team.name}</span>
                        <span className="lt-glance-value">{g.value}</span>
                      </Link>
                      {g.detail && <span className="lt-glance-detail">{g.detail}</span>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {zones.length > 0 && (
              <ul className="lt-legend" aria-label="Table zones">
                {zones.map((z) => (
                  <li key={z.key}><span className={`lt-swatch tone-${z.tone}`} aria-hidden="true" />{z.label}</li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

function Table({ entries, zones, compact }) {
  return (
    <div className="lt-scroll">
      <table className={`lt-table ${compact ? 'is-compact' : ''}`}>
        <thead>
          <tr>
            <th scope="col" className="lt-pos"><abbr title="Position">#</abbr></th>
            <th scope="col" className="lt-club">Team</th>
            <th scope="col"><abbr title="Played">P</abbr></th>
            <th scope="col"><abbr title="Won">W</abbr></th>
            <th scope="col"><abbr title="Drawn">D</abbr></th>
            <th scope="col"><abbr title="Lost">L</abbr></th>
            <th scope="col" className="lt-wide"><abbr title="Goals for">GF</abbr></th>
            <th scope="col" className="lt-wide"><abbr title="Goals against">GA</abbr></th>
            <th scope="col"><abbr title="Goal difference">GD</abbr></th>
            <th scope="col" className="lt-pts"><abbr title="Points">Pts</abbr></th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => {
            const tone = zoneTone(e, zones);
            const gd = parseInt(e.stats.goalDiff, 10);
            return (
              <tr key={e.id || e.rank} className={tone ? `tone-${tone}` : undefined} title={e.note?.description || undefined}>
                <td className="lt-pos">{e.rank}</td>
                <th scope="row" className="lt-club">
                  <Link to={paths.team({ id: e.team.id, name: e.team.name })} className="lt-team">
                    {e.team.logo ? (
                      <img src={e.team.logo} alt="" width="22" height="22" loading="lazy" />
                    ) : (
                      <span className="lt-team-blank" aria-hidden="true" />
                    )}
                    <span className="lt-team-name">{e.team.name}</span>
                    <span className="lt-team-short" aria-hidden="true">{e.team.shortName || e.team.name}</span>
                  </Link>
                </th>
                <td>{e.stats.played}</td>
                <td>{e.stats.wins}</td>
                <td>{e.stats.draws}</td>
                <td>{e.stats.losses}</td>
                <td className="lt-wide">{e.stats.goalsFor}</td>
                <td className="lt-wide">{e.stats.goalsAgainst}</td>
                <td className={gd > 0 ? 'is-pos' : gd < 0 ? 'is-neg' : undefined}>{signed(e.stats.goalDiff)}</td>
                <td className="lt-pts">{e.stats.points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
