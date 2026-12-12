import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAppStore } from '../store.js';
import { usePlayerProfile, useTeamSchedules, useLiveWindowMatches } from '../hooks/useMatches';
import { teamLeagueSlug } from '../api';
import { useDocumentHead } from '../hooks/useDocumentHead';
import { playerCard, birthYear } from '../ui/playerCard.js';
import { playerFromEspn } from '../seo/normalize.js';
import { teamSchedule, withDayScores } from '../ui/teamPage.js';
import { kitBackground } from '../ui/kitColors.js';
import { paths } from '../routes.js';
import { PlayerCard } from '../components/PlayerProfileModal';
import NextMatch from '../components/NextMatch';
import RecentMatches from '../components/player/RecentMatches';
import CareerPath from '../components/player/CareerPath';
import SeasonTrend from '../components/player/SeasonTrend';
import BallonDorRecord from '../components/player/BallonDorRecord';
import '../components/PlayerProfileModal.css';
import './PlayerPage.css';

/**
 * A player's own page (/player/:id/:name): the player card as a page, so
 * search engines can index every player. The profile works without knowing
 * the league ("all"); the season numbers then come from ESPN's summary.
 * Around the card: the club's next match, Ballon d'Or record, the last
 * matches they played, goals and assists by season and the clubs they've been at.
 */
export default function PlayerPage() {
  const { id } = useParams();
  const season = useAppStore((s) => s.selectedSeason);
  // 1. The profile (works without the league). 2. The club's league, from its
  // schedule (cached, shared with the home page). 3. The club's season stats.
  const first = usePlayerProfile(id, null, 'all', season);
  const teamId = first.data?.profile?.team?.id ? String(first.data.profile.team.id) : null;
  const [schedule] = useTeamSchedules(teamId ? [teamId] : []);
  const league = schedule?.data ? teamLeagueSlug(schedule.data.results, schedule.data.fixtures) : null;
  const full = usePlayerProfile(id, teamId, league, season, { enabled: Boolean(id && teamId && league) });
  const data = full.data || first.data;
  const { isLoading, error, refetch } = first;
  const card = useMemo(() => playerCard(data?.profile, data?.seasonStats, season), [data, season]);
  const head = useMemo(() => (data?.profile ? playerFromEspn(data.profile) : null), [data]);
  useDocumentHead(head);

  // The club's live or next match, kept current by the day scoreboards. A retired
  // player's "team" is their last club, whose matches are nothing to do with them.
  const { data: dayData } = useLiveWindowMatches();
  const events = schedule?.data;
  const next = useMemo(() => {
    if (!events || !teamId || !card || card.retired) return null;
    const own = teamSchedule([...events.results, ...events.fixtures], teamId, { upcoming: 2, results: 0 });
    const now = withDayScores(own, dayData?.matches);
    return now.live || now.upcoming[0] || null;
  }, [events, teamId, card, dayData]);
  const born = birthYear(data?.profile);

  return (
    <div className="content-layout">
      <div className="pp">
        <nav className="pp-crumb" aria-label="Breadcrumb">
          <Link to={paths.players()}>Players</Link>
          {card?.team && (
            <>
              <span aria-hidden="true"> › </span>
              <Link to={paths.team({ id: card.team.id, name: card.team.name })}>{card.team.name}</Link>
            </>
          )}
        </nav>

        {isLoading && (
          <div className="pp-card pc-loading" aria-busy="true">
            <span className="sr-only">Loading player…</span>
            <div className="pc-skel pc-skel-photo" />
            <div className="pc-skel" />
            <div className="pc-skel pc-skel-short" />
          </div>
        )}
        {!isLoading && (error || !card) && (
          <div className="pp-card pc-empty">
            <h1 className="pp-missing">Player not found</h1>
            <p>Couldn&apos;t load this player. Check your connection, or search for them.</p>
            <div className="pp-row">
              <button type="button" className="pc-btn" onClick={() => refetch()}>Try again</button>
              <Link className="pc-btn" to={paths.players()}>Search players</Link>
            </div>
          </div>
        )}
        {!isLoading && card && (
          <PlayerCard
            key={card.id}
            card={card}
            year={born}
            leagueSlug={league || 'all'}
            season={season}
            asPage
            side={(
              <>
                {next && (
                  <div className="pp-next" style={{ '--kit': kitBackground(card.team?.color) }}>
                    <NextMatch m={next} team={card.team} to={paths.match({ id: next.id, home: next.homeTeam, away: next.awayTeam })} />
                  </div>
                )}
                <BallonDorRecord id={card.id} name={card.name} born={born} />
              </>
            )}
          >
            {!card.retired && <RecentMatches id={card.id} isKeeper={card.isKeeper} />}
            <SeasonTrend card={card} />
            <CareerPath card={card} />
          </PlayerCard>
        )}
      </div>
    </div>
  );
}
