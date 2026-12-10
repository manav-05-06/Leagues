import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAppStore } from '../../store.js';
import { useLiveWindowMatches, useTeamSchedules } from '../../hooks/useMatches';
import { teamSchedule, kickoffText } from '../../ui/teamPage.js';
import { myTeamStatus, resultText } from '../../ui/myTeams.js';
import { paths } from '../../routes.js';
import './MyTeams.css';
import { darkCrest } from '../../ui/crest.js';

const MAX_TEAMS = 8;

/**
 * The teams you follow, first on the home page: a live score, today's game or
 * the next one, and the last result. Shows nothing until you follow a team.
 */
export default function MyTeams() {
  const followed = useAppStore((s) => s.followedTeams);
  const teams = useMemo(() => followed.slice(0, MAX_TEAMS), [followed]);
  const ids = teams.map((t) => t.id);
  const schedules = useTeamSchedules(ids);
  // Same cache and polling as the alerts, so live scores match the toasts.
  // Yesterday's too, so a game still on after midnight shows as live.
  const { data: today } = useLiveWindowMatches();

  const cards = useMemo(() => teams.map((t, i) => {
    const q = schedules[i];
    const raw = q?.data;
    const sched = raw ? teamSchedule([...raw.results, ...raw.fixtures], t.id, { upcoming: 2, results: 2 }) : null;
    return {
      team: { id: t.id, name: raw?.team?.displayName || t.name, logo: darkCrest(raw?.team?.logo || t.logo) },
      loading: q?.isLoading,
      ...myTeamStatus(t.id, sched, today?.matches),
    };
  }), [teams, schedules, today]);

  if (!teams.length) return null;

  return (
    <section className="myt" aria-labelledby="myt-h">
      <div className="myt-head">
        <h2 id="myt-h" className="myt-h">My teams</h2>
        <Link to={paths.saved()} className="myt-manage">Manage</Link>
      </div>
      <ul className="myt-list">
        {cards.map((c) => <li key={c.team.id}><TeamCard {...c} /></li>)}
      </ul>
    </section>
  );
}

function TeamCard({ team, loading, now, next, last }) {
  return (
    <article className={`myt-card ${now?.state === 'live' ? 'is-live' : ''}`}>
      <Link to={paths.team(team)} className="myt-team">
        {team.logo
          ? <img src={team.logo} alt="" width="28" height="28" loading="lazy" />
          : <span className="myt-blank" aria-hidden="true" />}
        <span className="myt-name">{team.name}</span>
      </Link>

      {now ? <NowGame game={now} teamId={team.id} />
        : next ? <NextGame m={next} />
          : loading ? <span className="myt-skel" aria-hidden="true" />
            : <p className="myt-quiet">No fixtures listed</p>}

      {last && (!now || now.state !== 'finished') && (
        <Link to={paths.match({ id: last.id, homeTeam: last.homeTeam, awayTeam: last.awayTeam })} className="myt-last">
          <span className={`myt-chip is-${last.outcome}`} aria-hidden="true">{last.outcome}</span>
          <span className="sr-only">{{ W: 'Won', D: 'Drew', L: 'Lost' }[last.outcome]}</span>
          <span className="myt-last-text">{resultText(last).replace(/^[WDL] /, '')}</span>
        </Link>
      )}
    </article>
  );
}

function NowGame({ game, teamId }) {
  const isHome = game.home.id === String(teamId);
  const opp = isHome ? game.away : game.home;
  const to = paths.match({ id: game.id, home: game.home.name, away: game.away.name });
  const hasScore = game.state !== 'upcoming' && game.score;
  let tag;
  if (game.state === 'live') tag = <span className="myt-tag is-live">Live {game.detail}</span>;
  else if (game.state === 'finished') tag = <span className="myt-tag">Full-time</span>;
  else tag = <span className="myt-tag is-today">Today {kickoffText(game.kickoff).when.replace(/^Today /, '')}</span>;
  return (
    <Link to={to} className="myt-game">
      {tag}
      {hasScore ? (
        <span className="myt-score">
          <span>{game.home.short}</span>
          <b>{game.score.home}–{game.score.away}</b>
          <span>{game.away.short}</span>
        </span>
      ) : (
        <span className="myt-vs">{isHome ? 'v' : 'at'} {opp.name}</span>
      )}
    </Link>
  );
}

function NextGame({ m }) {
  const { when } = kickoffText(m.date);
  return (
    <Link to={paths.match({ id: m.id, homeTeam: m.homeTeam, awayTeam: m.awayTeam })} className="myt-game">
      <span className="myt-tag">Next · {m.timeValid === false ? `${when.split(' · ')[0]} · time TBC` : when}</span>
      <span className="myt-vs">{m.home ? 'v' : 'at'} {m.opponent?.name}</span>
    </Link>
  );
}
