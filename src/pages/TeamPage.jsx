import { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ClipboardList, ListOrdered, ChevronRight } from 'lucide-react';
import { fetchFullTeamDetails } from '../api.js';
import { useLiveWindowMatches } from '../hooks/useMatches.js';
import { useLiveStandings } from '../hooks/useLiveStandings.js';
import FollowButton from '../components/alerts/FollowButton.jsx';
import CalendarButton from '../components/CalendarButton.jsx';
import { teamFromEspn } from '../seo/normalize.js';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import { paths, slugify } from '../routes.js';
import { useAppStore } from '../store.js';
import { teamSchedule, squadByPosition, seasonLeaders, standingSlice, formSummary, kickoffText, withDayScores, ordinal, squadSummary, sortSquad, SQUAD_SORTS } from '../ui/teamPage.js';
import { usePlayerPhotos } from '../hooks/usePlayerPhotos.js';
import PlayerPhoto from '../components/PlayerPhoto.jsx';
import { kitBackground } from '../ui/kitColors.js';
import './TeamPage.css';

const OUTCOME = { W: 'Win', D: 'Draw', L: 'Loss' };

function day(date) {
  return new Date(date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
function time(date) {
  return new Date(date).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export default function TeamPage({ onPlayerSelect }) {
  const { id, slug } = useParams();
  const navigate = useNavigate();
  const setTacticsSeed = useAppStore((s) => s.setTacticsSeed);
  const selectedSeason = useAppStore((s) => s.selectedSeason);

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['team-page', id],
    queryFn: () => fetchFullTeamDetails(id),
    staleTime: 60 * 60 * 1000,
    enabled: Boolean(id),
  });

  const normalized = useMemo(() => (data?.team ? teamFromEspn(data.team, data.schedule) : null), [data]);
  useDocumentHead(normalized);

  // The schedule is cached for an hour; the day scoreboards keep a live game's
  // score, minute and full time current (including one still on after midnight).
  const { data: dayData } = useLiveWindowMatches();
  const baseSchedule = useMemo(() => teamSchedule(data?.schedule?.events, id, { upcoming: 6, results: 6 }), [data, id]);
  const schedule = useMemo(() => withDayScores(baseSchedule, dayData?.matches, { results: 6 }), [baseSchedule, dayData]);
  // Every upcoming fixture, for the calendar download.
  const allFixtures = useMemo(() => teamSchedule(data?.schedule?.events, id, { upcoming: Infinity, results: 0 }).upcoming, [data, id]);
  const groups = useMemo(() => squadByPosition(data?.squad), [data]);
  const leaders = useMemo(() => seasonLeaders(data?.squad), [data]);
  // Every squad photo in a few batched lookups (also feeds the player cards).
  const { photoFor } = usePlayerPhotos(data?.squad);

  // League position and the teams around it, from the table (cached with the Tables page).
  // As it stands: same live table as the Tables page.
  const { data: standings } = useLiveStandings(data?.leagueSlug, selectedSeason, { enabled: Boolean(data?.leagueSlug) });
  const slice = useMemo(() => {
    const groupsList = standings?.groups || [];
    for (const g of groupsList) {
      const found = standingSlice(g.entries, id);
      if (found) return found;
    }
    return null;
  }, [standings, id]);

  // Canonical slug redirect if the slug doesn't match
  useEffect(() => {
    if (normalized?.name) {
      const canonicalSlug = slugify(normalized.name);
      if (canonicalSlug && slug !== canonicalSlug) {
        navigate(paths.team({ id, name: normalized.name }), { replace: true });
      }
    }
  }, [normalized, id, slug, navigate]);

  if (isLoading) {
    return (
      <div className="tp" aria-busy="true">
        <span className="sr-only">Loading team…</span>
        <div className="tp-skel tp-skel-head" />
        <div className="tp-skel" />
        <div className="tp-skel" />
      </div>
    );
  }

  // A failed refresh keeps the page that's already showing; the error is only for a first load.
  if (!data?.team) {
    return (
      <div className="tp tp-empty">
        <h1 className="tp-empty-h">{isError ? 'Couldn’t load this team' : 'Team not found'}</h1>
        <p>{isError ? 'Check your connection and try again.' : 'ESPN has no team with this link.'}</p>
        <div className="tp-actions">
          {isError && (
            <button type="button" className="tp-btn" onClick={() => refetch()} disabled={isFetching}>
              {isFetching ? 'Trying…' : 'Try again'}
            </button>
          )}
          <Link to={paths.home()} className="tp-btn">Back to matches</Link>
        </div>
      </div>
    );
  }

  const team = data.team;
  const logo = team.logos?.[0]?.href || team.logo;
  const kit = kitBackground(team.color);
  const leagueSlug = data.leagueSlug;

  const openTactics = () => {
    setTacticsSeed({
      league: leagueSlug,
      home: { id: team.id, name: team.displayName, logo, color: team.color },
      away: { id: '', name: 'Opponent' },
    });
    navigate(paths.tactics());
  };

  const matchLink = (m) => paths.match({ id: m.id, home: m.homeTeam, away: m.awayTeam });
  const featured = schedule.live || schedule.upcoming[0] || null;
  const fixtures = schedule.upcoming.filter((m) => m !== featured);
  const form = formSummary(schedule.results);
  const teamRef = { id: team.id, name: team.displayName, logo };

  return (
    <div className="tp" style={{ '--kit': kit }}>
      <header className="tp-head">
        <div className="tp-crest">
          {logo ? <img src={logo} alt="" width="80" height="80" /> : <span aria-hidden="true">{team.abbreviation}</span>}
        </div>
        <div className="tp-id">
          <h1 className="tp-name">{team.displayName}</h1>
          <p className="tp-standing">
            {[team.standingSummary, team.recordSummary && `W-D-L ${team.recordSummary}`].filter(Boolean).join(' · ')}
          </p>
        </div>
        <nav className="tp-actions" aria-label="More for this team">
          <FollowButton team={teamRef} />
          <Link to={paths.league(leagueSlug)} className="tp-btn">
            <CalendarDays size={16} aria-hidden="true" /> Fixtures
          </Link>
          <Link to={paths.table(leagueSlug)} className="tp-btn">
            <ListOrdered size={16} aria-hidden="true" /> Table
          </Link>
          <button type="button" className="tp-btn" onClick={openTactics}>
            <ClipboardList size={16} aria-hidden="true" /> Tactics
          </button>
        </nav>
      </header>

      {/* Laptops: main column and a side column. Phones: one column, in the order set by CSS. */}
      <div className="tp-layout">
        <div className="tp-main">
          {featured && <NextMatch m={featured} team={teamRef} to={matchLink(featured)} />}

          <div className="tp-grid tp-o-results">
            <section className="tp-section" aria-labelledby="tp-form">
              <div className="tp-h-row">
                <h2 id="tp-form" className="tp-h">Recent results</h2>
                {schedule.results.length > 0 && (
                  <span className="tp-form" aria-label={`Form, newest first: ${schedule.results.map((m) => OUTCOME[m.outcome]).join(', ')}`}>
                    {schedule.results.map((m) => (
                      <span key={m.id} className={`tp-chip is-${m.outcome}`} aria-hidden="true">{m.outcome}</span>
                    ))}
                  </span>
                )}
              </div>
              {schedule.results.length ? (
                <>
                  <ul className="tp-list">
                    {schedule.results.map((m) => (
                      <li key={m.id}>
                        <Link to={matchLink(m)} className="tp-row">
                          <span className="tp-when">
                            <span>{day(m.date)}</span>
                            <span className="tp-sub">{m.home ? 'Home' : 'Away'}</span>
                          </span>
                          <Opponent m={m} />
                          <span className={`tp-score is-${m.outcome}`} title={OUTCOME[m.outcome]}>
                            {m.gf}–{m.ga}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <p className="tp-sub">
                    Last {schedule.results.length}: {form.w}W {form.d}D {form.l}L · scored {form.gf}, conceded {form.ga}
                  </p>
                </>
              ) : (
                <p className="tp-note">No results yet this season.</p>
              )}
            </section>

            <section className="tp-section" aria-labelledby="tp-next">
              <div className="tp-h-row">
                <h2 id="tp-next" className="tp-h">{featured ? 'After that' : 'Next matches'}</h2>
                <CalendarButton team={{ name: team.displayName || team.name }} matches={allFixtures} linkFor={matchLink} />
              </div>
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
          </div>

          <Squad
            squad={data.squad}
            groups={groups}
            photoFor={photoFor}
            onOpen={(p) => onPlayerSelect?.({ id: p.id, teamId: team.id, leagueSlug })}
          />
        </div>

        <aside className="tp-side">
          {slice && <Standing slice={slice} leagueSlug={leagueSlug} league={standings?.leagueName} />}
          {leaders.length > 0 && (
            <section className="tp-card tp-o-leaders" aria-labelledby="tp-leaders">
              <h2 id="tp-leaders" className="tp-card-h">Season leaders</h2>
              <div className="tp-leaders">
                {leaders.map((c) => (
                  <div key={c.key} className="tp-leader-cat">
                    <h3 className="tp-group-h">{c.label}</h3>
                    <ol className="tp-leader-list">
                      {c.players.map((p, i) => (
                        <li key={p.id}>
                          <button type="button" className="tp-leader" onClick={() => onPlayerSelect?.({ id: p.id, teamId: team.id, leagueSlug })}>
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
        </aside>
      </div>
    </div>
  );
}

/**
 * The squad: by position, or one list by goals, assists or appearances.
 * Each player has a photo (shirt number on it); a tap opens their card.
 */
function Squad({ squad, groups, photoFor, onOpen }) {
  const [sort, setSort] = useState('position');
  const sum = useMemo(() => squadSummary(squad), [squad]);
  const lists = sort === 'position'
    ? groups
    : [{ key: sort, label: `By ${SQUAD_SORTS.find((x) => x.key === sort).label.toLowerCase()}`, players: sortSquad(squad, sort) }];
  const facts = [
    `${sum.count} players`,
    sum.avgAge && `average age ${sum.avgAge}`,
    sum.nations > 1 && `${sum.nations} nationalities`,
    sum.injured > 0 && `${sum.injured} injured`,
  ].filter(Boolean).join(' · ');

  return (
    <section className="tp-section tp-o-squad" aria-labelledby="tp-squad">
      <div className="tp-h-row">
        <h2 id="tp-squad" className="tp-h">Squad</h2>
        {sum.count > 0 && (
          <div className="tp-seg" role="group" aria-label="Order the squad by">
            {SQUAD_SORTS.map((o) => (
              <button key={o.key} type="button" aria-pressed={sort === o.key} onClick={() => setSort(o.key)}>{o.label}</button>
            ))}
          </div>
        )}
      </div>
      {sum.count > 0 && <p className="tp-sub tp-squad-facts">{facts} · tap a player for their card</p>}
      {lists.length ? (
        <div className="tp-groups">
          {lists.map((g) => (
            <div key={g.key} className="tp-group">
              <h3 className="tp-group-h">{g.label} <span className="tp-group-n">{g.players.length}</span></h3>
              <ol className="tp-squad">
                {g.players.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="tp-player" onClick={() => onOpen(p)}>
                      <span className="tp-player-photo">
                        <PlayerPhoto name={p.name} src={photoFor(p)} year={p.born} size={48} lookup={false} />
                        {p.jersey && <span className="tp-num" aria-label={`Shirt ${p.jersey}`}>{p.jersey}</span>}
                      </span>
                      <span className="tp-player-id">
                        <span className="tp-player-name">
                          <span className="tp-player-text">{p.name}</span>
                          {p.injured && <span className="tp-injured" title="Injured">Injured</span>}
                        </span>
                        <span className="tp-player-sub">
                          {p.stats?.apps > 0
                            ? <span className="tp-apps" title={`${p.stats.apps} appearances`}>{p.stats.apps} {p.stats.apps === 1 ? 'app' : 'apps'}</span>
                            : <span className="tp-apps">No games yet</span>}
                          {p.stats?.goals > 0 && <span className={`tp-stat ${sort === 'goals' ? 'is-on' : ''}`} title={`${p.stats.goals} goals`}>{p.stats.goals} G</span>}
                          {p.stats?.assists > 0 && <span className={`tp-stat ${sort === 'assists' ? 'is-on' : ''}`} title={`${p.stats.assists} assists`}>{p.stats.assists} A</span>}
                        </span>
                      </span>
                      <span className="tp-player-meta">
                        {p.flag && <img src={p.flag} alt={p.nationality} title={p.nationality} width="18" height="12" loading="lazy" />}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      ) : (
        <p className="tp-note">ESPN has no squad list for this team.</p>
      )}
    </section>
  );
}

/** The live or next match, big, with a countdown. */
function NextMatch({ m, team, to }) {
  const live = m.state === 'in';
  // Tick each minute so the countdown and "Today"/"Tomorrow" stay right (e.g. past midnight).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => clearInterval(t);
  }, []);
  const { when, countdown } = kickoffText(m.date, now);
  const us = { name: team.name, logo: team.logo };
  const them = { name: m.opponent.name, logo: m.opponent.logo };
  const [left, right] = m.home ? [us, them] : [them, us];
  return (
    <Link to={to} className={`tp-next ${live ? 'is-live' : ''}`} aria-label={`${live ? 'Live now' : 'Next match'}: ${left.name} v ${right.name}, ${live ? m.detail : when}`}>
      <span className="tp-next-top">
        {live
          ? <span className="tp-live"><span className="tp-live-dot" aria-hidden="true" />Live {m.detail}</span>
          : <span className="tp-next-label">Next match</span>}
        {m.competition && <span className="tp-sub">{m.competition}</span>}
      </span>
      <span className="tp-next-body">
        <span className="tp-next-team is-left">
          <span className="tp-next-name">{left.name}</span>
          {left.logo ? <img src={left.logo} alt="" width="56" height="56" /> : <span className="tp-opp-blank" aria-hidden="true" />}
        </span>
        <span className="tp-next-mid">
          {live
            ? <span className="tp-next-score">{m.home ? `${m.gf ?? 0}–${m.ga ?? 0}` : `${m.ga ?? 0}–${m.gf ?? 0}`}</span>
            : <>
              <span className="tp-next-when">{when}</span>
              {countdown && <span className="tp-next-count">{countdown}</span>}
            </>}
        </span>
        <span className="tp-next-team is-right">
          {right.logo ? <img src={right.logo} alt="" width="56" height="56" /> : <span className="tp-opp-blank" aria-hidden="true" />}
          <span className="tp-next-name">{right.name}</span>
        </span>
      </span>
      <span className="tp-next-cta">Match centre <ChevronRight size={14} aria-hidden="true" /></span>
    </Link>
  );
}

/** League position, key numbers and the teams around it. */
function Standing({ slice, leagueSlug, league }) {
  const e = slice.entry;
  const st = e.stats || {};
  const gd = parseInt(st.goalDiff, 10);
  return (
    <section className="tp-card tp-o-standing" aria-labelledby="tp-standing-h">
      <div className="tp-card-row">
        <h2 id="tp-standing-h" className="tp-card-h">{league || 'League'}</h2>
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
                  <span className="tp-mini-team">{r.team?.logo && <img src={r.team.logo} alt="" width="18" height="18" />}{r.team?.shortName || r.team?.name}</span>
                ) : (
                  <Link to={paths.team({ id: r.team?.id, name: r.team?.name })} className="tp-mini-team">
                    {r.team?.logo && <img src={r.team.logo} alt="" width="18" height="18" loading="lazy" />}{r.team?.shortName || r.team?.name}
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
