import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, Star } from 'lucide-react';
import { useAppStore } from '../store';
import { useLiveStandings } from '../hooks/useLiveStandings.js';
import { useLeagueSeason } from '../hooks/useMatches.js';
import ScoresDelayedNote from './matches/ScoresDelayedNote.jsx';
import { useRowShift } from '../hooks/useRowShift.js';
import TableMove from './TableMove.jsx';
import { ALL_LEAGUES } from '../constants/leagues';
import { paths } from '../routes.js';
import { tableZones, zoneTone, signed, seasonLabel, gamesPlayed, seasonGlance, teamRuns, venueTable } from '../ui/leagueTable.js';
import { seasonOptions } from '../ui/seasons.js';
import LeagueStats from './LeagueStats.jsx';
import './LeagueTable.css';


/**
 * League page (Terrace style): the table (one per group for tournaments) at
 * /league/x/table, or player and team stats at /league/x/stats.
 */
export default function LeagueTable({ view = 'table', onPlayerSelect }) {
  const navigate = useNavigate();
  const pathFor = (v, s) => (v === 'stats' ? paths.stats(s) : paths.table(s));
  const selectedLeague = useAppStore((s) => s.selectedLeague);
  const selectedSeason = useAppStore((s) => s.selectedSeason);
  const setSelectedSeason = useAppStore((s) => s.setSelectedSeason);
  const slug = selectedLeague === 'all' ? 'eng.1' : selectedLeague;

  // The table as it stands: live scores added, rows moved (see useLiveStandings).
  const { data, isLoading, error, refetch, isFetching, isLive, scoresBehind } = useLiveStandings(slug, selectedSeason);
  const league = ALL_LEAGUES.find((l) => l.id === slug);
  const groups = useMemo(() => (data?.groups || []).filter((g) => g.entries?.length), [data]);
  const zones = useMemo(() => tableZones(groups), [groups]);
  const played = gamesPlayed(groups);
  const isGroups = groups.length > 1;
  const glance = useMemo(() => (groups.length === 1 ? seasonGlance(groups[0].entries) : []), [groups]);

  const name = league?.name || data?.leagueName || 'League table';

  // The season's matches (shared with the Fixtures page) give each team's
  // form, next game and the home and away tables.
  const season = useLeagueSeason(slug, selectedSeason, { enabled: view === 'table' });
  const seasonMatches = season?.data?.matches;
  const runs = useMemo(() => teamRuns(seasonMatches), [seasonMatches]);
  const hasRuns = runs.size > 0;
  const [venue, setVenue] = useState('overall');
  const canSplit = groups.length === 1 && hasRuns;
  const split = useMemo(
    () => (canSplit && venue !== 'overall' ? venueTable(groups[0].entries, seasonMatches, venue) : null),
    [canSplit, venue, groups, seasonMatches],
  );
  const followed = useAppStore((s) => s.followedTeams);
  const followedIds = useMemo(() => new Set((followed || []).map((t) => String(t.id))), [followed]);

  return (
    <div className="lt">
      <header className="lt-head">
        <div className="lt-crest">
          {league?.logo ? <img src={league.logo} alt="" width="56" height="56" /> : null}
        </div>
        <div className="lt-id">
          <h1 className="lt-name">{name}</h1>
          <p className="lt-sub">
            {seasonLabel(selectedSeason, slug)} {view === 'stats' ? 'stats' : 'table'}
            {view === 'table' && played > 0 && <> · {played} {played === 1 ? 'game' : 'games'} played</>}
            {view === 'table' && isLive && (
              <span className="lt-live-badge"><span className="lt-live-dot" aria-hidden="true" />Live · as it stands</span>
            )}
          </p>
        </div>
        <div className="lt-controls">
          <label className="lt-field">
            <span className="sr-only">Competition</span>
            <select
              value={slug}
              onChange={(e) => navigate(pathFor(view, e.target.value))}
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
              {seasonOptions(slug, { selected: selectedSeason }).map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
          <Link to={paths.league(slug)} className="lt-btn">
            <CalendarDays size={16} aria-hidden="true" /> Fixtures
          </Link>
        </div>
      </header>

      {view === 'table' && scoresBehind && <ScoresDelayedNote />}

      <nav className="lt-views" aria-label="Show">
        <Link className="lt-view" to={paths.table(slug)} aria-current={view === 'table' ? 'page' : undefined} replace>Table</Link>
        <Link className="lt-view" to={paths.stats(slug)} aria-current={view === 'stats' ? 'page' : undefined} replace>Stats</Link>
      </nav>

      {view === 'stats' && (
        <LeagueStats slug={slug} season={selectedSeason} name={name} onPlayerSelect={onPlayerSelect} />
      )}

      {view === 'table' && isLoading && (
        <div className="lt-card" aria-busy="true">
          <span className="sr-only">Loading table…</span>
          {/* About a league's height, so the footer doesn't jump down when the table arrives. */}
          {Array.from({ length: 20 }, (_, i) => <div key={i} className="lt-skel" />)}
        </div>
      )}

      {/* A failed refresh (polled while live) keeps the table; the error is only for a first load. */}
      {view === 'table' && !isLoading && error && !data && (
        <div className="lt-empty">
          <p>Couldn&apos;t load this table. Check your connection and try again.</p>
          <button type="button" className="lt-btn" onClick={() => refetch()} disabled={isFetching}>
            {isFetching ? 'Trying…' : 'Try again'}
          </button>
        </div>
      )}

      {view === 'table' && !isLoading && data && groups.length === 0 && (
        <div className="lt-empty">
          <p>No table for {name} in {seasonLabel(selectedSeason, slug)}. Knockout cups don&apos;t have one.</p>
          <Link to={paths.league(slug)} className="lt-btn">See fixtures and results</Link>
        </div>
      )}

      {view === 'table' && !isLoading && groups.length > 0 && (
        <div className={`lt-body ${glance.length ? 'has-aside' : ''}`}>
          <div className={isGroups ? 'lt-groups' : 'lt-main'}>
            {canSplit && (
              <div className="lt-venue-row">
                <div className="lt-venue" role="group" aria-label="Games counted">
                  {[['overall', 'Overall'], ['home', 'Home'], ['away', 'Away']].map(([v, label]) => (
                    <button key={v} type="button" className="lt-venue-btn" aria-pressed={venue === v} onClick={() => setVenue(v)}>{label}</button>
                  ))}
                </div>
                {split && !split.complete && (
                  <span className="lt-venue-note">From the results ESPN lists; a game or two may be missing.</span>
                )}
              </div>
            )}
            {groups.map((g) => (
              <section key={g.groupName} className="lt-card" aria-label={isGroups ? g.groupName : `${name} table${split ? ` (${venue} games)` : ''}`}>
                {isGroups && <h2 className="lt-group-h">{g.groupName}</h2>}
                <Table
                  entries={split ? split.entries : g.entries}
                  zones={split ? [] : zones}
                  compact={isGroups}
                  runs={hasRuns && !isGroups ? runs : null}
                  followedIds={followedIds}
                  showMoves={!split}
                />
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

/** The team's game in play (or just finished): "2–0 v Spurs 61'", coloured by how it's going. */
function LiveChip({ live }) {
  const state = live.gf > live.ga ? 'is-win' : live.gf < live.ga ? 'is-loss' : 'is-draw';
  const opp = live.opponent?.abbr || live.opponent?.shortName || live.opponent?.name || '';
  const done = live.status !== 'live';
  return (
    <Link
      to={paths.match({ id: live.matchId })}
      className={`lt-live-chip ${state} ${done ? 'is-done' : ''}`}
      aria-label={`${done ? 'Full time' : 'Live'}: ${live.gf}–${live.ga} ${live.home ? 'v' : 'at'} ${opp}${done ? '' : `, ${live.minute}`}`}
    >
      {!done && <span className="lt-live-dot" aria-hidden="true" />}
      <span className="tabular-nums">{live.gf}–{live.ga}</span>
      <span className="lt-live-opp">{live.home ? 'v' : '@'} {opp}</span>
      <span className="lt-live-min">{done ? 'FT' : live.minute}</span>
    </Link>
  );
}

function Table({ entries, zones, compact, runs, followedIds, showMoves = true }) {
  const rowRef = useRowShift(entries.map((e) => String(e.team?.id ?? e.id ?? e.rank)));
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
            {runs && <th scope="col" className="lt-form-col"><abbr title="Last 5 league games, newest on the right">Form</abbr></th>}
            {runs && <th scope="col" className="lt-next-col"><abbr title="Next league game">Next</abbr></th>}
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => {
            const tone = zoneTone(e, zones);
            const gd = parseInt(e.stats.goalDiff, 10);
            const key = String(e.team?.id ?? e.id ?? e.rank);
            const isFollowed = followedIds?.has(String(e.team?.id));
            const cls = [tone ? `tone-${tone}` : '', e.live ? 'is-live' : '', isFollowed ? 'is-followed' : ''].filter(Boolean).join(' ');
            const run = runs?.get(String(e.team?.id));
            return (
              <tr key={key} ref={rowRef(key)} className={cls || undefined} title={e.note?.description || undefined}>
                <td className="lt-pos">
                  {e.rank}
                  {showMoves && <TableMove rank={e.rank} prevRank={e.prevRank} />}
                </td>
                <th scope="row" className="lt-club">
                  <span className="lt-club-cell">
                    <Link to={paths.team({ id: e.team.id, name: e.team.name })} className="lt-team" aria-label={e.team.name}>
                      {e.team.logo ? (
                        <img src={e.team.logo} alt="" width="22" height="22" loading="lazy" />
                      ) : (
                        <span className="lt-team-blank" aria-hidden="true" />
                      )}
                      <span className="lt-team-name">{e.team.name}</span>
                      <span className="lt-team-short" aria-hidden="true">{e.team.shortName || e.team.name}</span>
                      {isFollowed && <Star size={12} className="lt-followed" aria-label="You follow this team" fill="currentColor" />}
                    </Link>
                    {e.live && <LiveChip live={e.live} />}
                  </span>
                </th>
                <td>{e.stats.played}</td>
                <td>{e.stats.wins}</td>
                <td>{e.stats.draws}</td>
                <td>{e.stats.losses}</td>
                <td className="lt-wide">{e.stats.goalsFor}</td>
                <td className="lt-wide">{e.stats.goalsAgainst}</td>
                <td className={gd > 0 ? 'is-pos' : gd < 0 ? 'is-neg' : undefined}>{signed(e.stats.goalDiff)}</td>
                <td className="lt-pts">{e.stats.points}</td>
                {runs && <td className="lt-form-col"><Form form={run?.form || []} /></td>}
                {runs && <td className="lt-next-col"><Next next={run?.next} /></td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The last five results as W/D/L blocks, oldest first, each a link to its match. */
function Form({ form }) {
  if (!form.length) return <span className="lt-form-none">–</span>;
  return (
    <span className="lt-form">
      {form.map((f, i) => {
        const label = `${{ W: 'Won', D: 'Drew', L: 'Lost' }[f.outcome]} ${f.gf}–${f.ga} ${f.home ? 'v' : 'at'} ${f.opponent.name}`;
        return (
          <Link key={f.matchId} to={paths.match({ id: f.matchId })} className={`lt-form-r is-${f.outcome} ${i === form.length - 1 ? 'is-last' : ''}`} title={label} aria-label={label}>
            {f.outcome}
          </Link>
        );
      })}
    </span>
  );
}

/** The next opponent's crest, linking to the fixture. */
function Next({ next }) {
  if (!next) return <span className="lt-form-none">–</span>;
  const when = new Date(next.kickoff).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const label = `Next: ${next.home ? 'v' : 'at'} ${next.opponent.name}, ${when}`;
  return (
    <Link to={paths.match({ id: next.matchId })} className="lt-next" title={label} aria-label={label}>
      {next.opponent.logo
        ? <img src={next.opponent.logo} alt="" width="22" height="22" loading="lazy" />
        : <span className="lt-next-short">{next.opponent.short}</span>}
      <span className="lt-next-ha" aria-hidden="true">{next.home ? 'H' : 'A'}</span>
    </Link>
  );
}
