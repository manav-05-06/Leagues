// The team panel on the matches page: shown beside the list (above it on
// phones) while one team is picked in the team filter. The team at a glance:
// next or live match, form, league position, top scorers, fixtures and
// results. Same data as its team page (and the same cache, so opening the
// team page from here is instant), in the team page's look.
import { useEffect, useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { X, ChevronRight, ChevronDown } from 'lucide-react';
import { fetchFullTeamDetails } from '../../api.js';
import { useLiveWindowMatches } from '../../hooks/useMatches.js';
import { useLiveStandings } from '../../hooks/useLiveStandings.js';
import FollowButton from '../alerts/FollowButton.jsx';
import { useAppStore } from '../../store.js';
import { paths } from '../../routes.js';
import { teamSchedule, withDayScores, formSummary, standingSlice, seasonLeaders, kickoffText, ordinal } from '../../ui/teamPage.js';
import { getLeagueSeo } from '../../seo/leagues.js';
import { competitionName } from '../../ui/playerCareer.js';
import { kitBackground } from '../../ui/kitColors.js';
import { usePlayerPhotos } from '../../hooks/usePlayerPhotos.js';
import PlayerPhoto from '../PlayerPhoto.jsx';
import '../../pages/TeamPage.css';
import './TeamPanel.css';

const OUTCOME = { W: 'Win', D: 'Draw', L: 'Loss' };
const RESULTS = 5;
const FIXTURES = 3;

const day = (date) => new Date(date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const time = (date) => new Date(date).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
const matchLink = (m) => paths.match({ id: m.id, home: m.homeTeam, away: m.awayTeam });

/**
 * @param team    { id, name, logo } from the team filter: shown while the details load
 * @param onClose stop showing this team (clears the team filter)
 */
export default function TeamPanel({ team, onClose }) {
  const id = String(team.id);
  const season = useAppStore((s) => s.selectedSeason);
  const setSelectedPlayer = useAppStore((s) => s.setSelectedPlayer);
  const [expanded, setExpanded] = useState(false);
  const baseId = useId();

  // A different team starts folded again (phones).
  const [shownFor, setShownFor] = useState(id);
  if (shownFor !== id) {
    setShownFor(id);
    setExpanded(false);
  }

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['team-page', id], // the team page's own cache entry
    queryFn: () => fetchFullTeamDetails(id),
    staleTime: 60 * 60 * 1000,
  });

  // The schedule is cached for an hour; the day scoreboards keep a live game current.
  const { data: dayData } = useLiveWindowMatches();
  const schedule = useMemo(
    () => withDayScores(teamSchedule(data?.schedule?.events, id, { upcoming: FIXTURES + 1, results: RESULTS }), dayData?.matches, { results: RESULTS }),
    [data, id, dayData],
  );

  const leagueSlug = data?.leagueSlug;
  const { data: standings } = useLiveStandings(leagueSlug, season, { enabled: Boolean(leagueSlug) });
  const slice = useMemo(() => {
    for (const g of standings?.groups || []) {
      const found = standingSlice(g.entries, id, 2);
      if (found) return found;
    }
    return null;
  }, [standings, id]);
  const leaders = useMemo(
    () => seasonLeaders(data?.squad, 3).filter((c) => c.key === 'goals' || c.key === 'assists'),
    [data],
  );
  // Photos for just these few (the team page loads the whole squad's).
  const leaderList = useMemo(() => leaders.flatMap((c) => c.players), [leaders]);
  const { photoFor } = usePlayerPhotos(leaderList);

  const t = data?.team;
  const name = t?.displayName || team.name;
  const logo = t?.logos?.[0]?.href || team.logo;
  const teamRef = { id, name, logo };
  const summary = [t?.standingSummary, t?.recordSummary && `W-D-L ${t.recordSummary}`].filter(Boolean);
  const featured = schedule?.live || schedule?.upcoming[0] || null;
  const fixtures = (schedule?.upcoming || []).filter((m) => m !== featured).slice(0, FIXTURES);
  const results = schedule?.results || [];
  const openPlayer = (p) => setSelectedPlayer({ id: p.id, teamId: id, leagueSlug });

  return (
    <aside className="team-panel" aria-labelledby={`${baseId}-name`} style={{ '--kit': kitBackground(t?.color) }}>
      <header className="team-panel-head">
        <span className="team-panel-crest">
          {logo ? <img src={logo} alt="" width="48" height="48" /> : <span aria-hidden="true">{(name || '?').slice(0, 3)}</span>}
        </span>
        <div className="team-panel-id">
          <h2 id={`${baseId}-name`} className="team-panel-name">{name}</h2>
          {summary.length > 0 && (
            <p className="team-panel-standing">
              {summary.map((part, i) => <span key={part}>{i > 0 && ' · '}{part}</span>)}
            </p>
          )}
        </div>
        <button type="button" className="team-panel-close" onClick={onClose} aria-label={`Close ${name} and show all teams`}>
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      <div className="team-panel-actions">
        <FollowButton team={teamRef} className="tp-btn" />
        <Link to={paths.team(teamRef)} className="tp-btn">
          Team page <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </div>

      {isLoading ? (
        <div className="team-panel-body" aria-busy="true">
          <span className="sr-only">Loading {name}…</span>
          <div className="tp-skel team-panel-skel" />
          <div className="tp-skel team-panel-skel" />
        </div>
      ) : !t ? (
        <div className="team-panel-body">
          <p className="tp-note">Couldn’t load {name}’s details.</p>
          <button type="button" className="tp-btn" onClick={() => refetch()} disabled={isFetching}>
            {isFetching ? 'Trying…' : 'Try again'}
          </button>
        </div>
      ) : (
        <div className="team-panel-body">
          {featured && <NextUp m={featured} team={teamRef} />}

          {results.length > 0 && <Form results={results} />}

          <button
            type="button"
            className="team-panel-toggle"
            aria-expanded={expanded}
            aria-controls={`${baseId}-more`}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? 'Show less' : `More about ${name}`}
            <ChevronDown size={16} aria-hidden="true" className={expanded ? 'is-up' : undefined} />
          </button>

          <div id={`${baseId}-more`} className={`team-panel-more ${expanded ? 'is-open' : ''}`}>
            {slice && <Position slice={slice} leagueSlug={leagueSlug} league={standings?.leagueName} />}

            {leaders.length > 0 && (
              <section className="team-panel-section" aria-labelledby={`${baseId}-leaders`}>
                <h3 id={`${baseId}-leaders`} className="team-panel-h">Top players</h3>
                {/* ESPN's squad numbers count this competition only. */}
                <p className="tp-card-note">{getLeagueSeo(leagueSlug)?.name || competitionName(leagueSlug)} only</p>
                <div className="tp-leaders">
                  {leaders.map((c) => (
                    <div key={c.key} className="tp-leader-cat">
                      <h4 className="tp-group-h">{c.label}</h4>
                      <ol className="tp-leader-list">
                        {c.players.map((p, i) => (
                          <li key={p.id}>
                            <button type="button" className="tp-leader" onClick={() => openPlayer(p)}>
                              <span className="tp-leader-rank">{i + 1}</span>
                              <PlayerPhoto name={p.name} src={photoFor(p)} year={p.born} size={28} lookup={false} />
                              <span className="tp-leader-name">{p.name}</span>
                              <span className="tp-leader-v">{p.text}</span>
                            </button>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="team-panel-section" aria-labelledby={`${baseId}-next`}>
              <h3 id={`${baseId}-next`} className="team-panel-h">{featured ? 'After that' : 'Next matches'}</h3>
              {fixtures.length ? (
                <ul className="tp-list">
                  {fixtures.map((m) => (
                    <li key={m.id}>
                      <Link to={matchLink(m)} className="tp-row">
                        <span className="tp-when">
                          <span>{day(m.date)}</span>
                          <span className="tp-sub">{time(m.date)}</span>
                        </span>
                        <Opponent m={m} />
                        <span className="tp-tag" title={m.home ? 'Home' : 'Away'}>{m.home ? 'H' : 'A'}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="tp-note">{featured ? 'Nothing else scheduled yet.' : 'No fixtures scheduled yet.'}</p>
              )}
            </section>

            <section className="team-panel-section" aria-labelledby={`${baseId}-results`}>
              <h3 id={`${baseId}-results`} className="team-panel-h">Recent results</h3>
              {results.length ? (
                <ul className="tp-list">
                  {results.map((m) => (
                    <li key={m.id}>
                      <Link to={matchLink(m)} className="tp-row">
                        <span className="tp-when">
                          <span>{day(m.date)}</span>
                          <span className="tp-sub">{m.home ? 'Home' : 'Away'}</span>
                        </span>
                        <Opponent m={m} />
                        <span className={`tp-score is-${m.outcome}`} title={OUTCOME[m.outcome]}>{m.gf}–{m.ga}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="tp-note">No results yet this season.</p>
              )}
            </section>
          </div>
        </div>
      )}
    </aside>
  );
}

/** The live or next match, with a countdown. */
function NextUp({ m, team }) {
  const live = m.state === 'in';
  // Tick each minute so the countdown and "Today"/"Tomorrow" stay right.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);
  const { when, countdown } = kickoffText(m.date, now);
  const us = team.name;
  const them = m.opponent.name;
  const [left, right] = m.home ? [us, them] : [them, us];
  const score = m.home ? `${m.gf ?? 0}–${m.ga ?? 0}` : `${m.ga ?? 0}–${m.gf ?? 0}`;
  return (
    <Link
      to={matchLink(m)}
      className={`team-panel-next ${live ? 'is-live' : ''}`}
      aria-label={`${live ? 'Live now' : 'Next match'}: ${left} v ${right}, ${live ? `${score}, ${m.detail}` : when}`}
    >
      <span className="team-panel-next-top">
        {live
          ? <span className="tp-live"><span className="tp-live-dot" aria-hidden="true" />Live {m.detail}</span>
          : <span className="team-panel-next-label">Next match</span>}
      </span>
      <span className="team-panel-next-body">
        <Opponent m={m} />
        {live
          ? <span className="team-panel-next-score">{score}</span>
          : <span className="tp-tag" title={m.home ? 'Home' : 'Away'}>{m.home ? 'H' : 'A'}</span>}
      </span>
      {!live && (
        <span className="team-panel-next-when">
          {m.timeValid === false ? day(m.date) : when}
          {countdown && <span className="tp-sub"> · {countdown}</span>}
        </span>
      )}
    </Link>
  );
}

/** Last results as W/D/L chips (newest first) and their totals. */
function Form({ results }) {
  const f = formSummary(results);
  return (
    <div className="team-panel-form">
      <span className="tp-form" aria-label={`Form, newest first: ${results.map((m) => OUTCOME[m.outcome]).join(', ')}`}>
        {results.map((m) => (
          <span key={m.id} className={`tp-chip is-${m.outcome}`} aria-hidden="true">{m.outcome}</span>
        ))}
      </span>
      <span className="tp-sub">
        Last {results.length}: {f.w}W {f.d}D {f.l}L · scored {f.gf}, conceded {f.ga}
      </span>
    </div>
  );
}

/** League position and the teams around it. */
function Position({ slice, leagueSlug, league }) {
  const e = slice.entry;
  const st = e.stats || {};
  const gd = parseInt(st.goalDiff, 10);
  return (
    <section className="team-panel-section" aria-label={`${league || 'League'} position`}>
      <div className="tp-card-row">
        <h3 className="team-panel-h">{league || 'League'}</h3>
        <Link to={paths.table(leagueSlug)} className="tp-card-link">Full table <ChevronRight size={14} aria-hidden="true" /></Link>
      </div>
      <div className="tp-pos">
        <span className="tp-pos-n">{e.rank}<span className="tp-pos-suffix">{ordinal(e.rank)}</span></span>
        <span className="tp-pos-of">of {slice.total}</span>
        <dl className="tp-pos-stats">
          <div><dt>Pts</dt><dd>{st.points}</dd></div>
          <div><dt>P</dt><dd>{st.played}</dd></div>
          <div><dt>W-D-L</dt><dd>{st.wins}-{st.draws}-{st.losses}</dd></div>
          <div><dt>GD</dt><dd>{Number.isFinite(gd) && gd > 0 ? `+${gd}` : st.goalDiff}</dd></div>
        </dl>
      </div>
      <table className="tp-mini">
        <caption className="sr-only">Teams around them in the table</caption>
        <thead><tr><th scope="col">#</th><th scope="col">Team</th><th scope="col">GD</th><th scope="col">Pts</th></tr></thead>
        <tbody>
          {slice.rows.map((r) => (
            <tr key={r.team?.id || r.rank} className={r.isTeam ? 'is-team' : undefined} aria-current={r.isTeam ? 'true' : undefined}>
              <td>{r.rank}</td>
              <th scope="row">
                {r.isTeam ? (
                  <span className="tp-mini-team">
                    {r.team?.logo && <img src={r.team.logo} alt="" width="18" height="18" />}
                    {r.team?.shortName || r.team?.name}
                  </span>
                ) : (
                  <Link to={paths.team({ id: r.team?.id, name: r.team?.name })} className="tp-mini-team">
                    {r.team?.logo && <img src={r.team.logo} alt="" width="18" height="18" loading="lazy" />}
                    {r.team?.shortName || r.team?.name}
                  </Link>
                )}
              </th>
              <td>{r.stats?.goalDiff}</td>
              <td className="tp-mini-pts">{r.stats?.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Opponent({ m }) {
  return (
    <span className="tp-opp">
      {m.opponent.logo ? (
        <img src={m.opponent.logo} alt="" width="24" height="24" loading="lazy" />
      ) : (
        <span className="tp-opp-blank" aria-hidden="true" />
      )}
      <span className="tp-opp-text">
        <span className="tp-opp-name">{m.home ? '' : 'at '}{m.opponent.name}</span>
        {m.competition && <span className="tp-sub">{m.competition}</span>}
      </span>
    </span>
  );
}
