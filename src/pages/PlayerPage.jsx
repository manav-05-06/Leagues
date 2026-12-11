import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAppStore } from '../store.js';
import { usePlayerProfile, useTeamSchedules } from '../hooks/useMatches';
import { teamLeagueSlug } from '../api';
import { useDocumentHead } from '../hooks/useDocumentHead';
import { playerCard, birthYear } from '../ui/playerCard.js';
import { playerFromEspn } from '../seo/normalize.js';
import { paths } from '../routes.js';
import { PlayerCard } from '../components/PlayerProfileModal';
import '../components/PlayerProfileModal.css';
import './PlayerPage.css';

/**
 * A player's own page (/player/:id/:name): the player card as a page, so
 * search engines can index every player. The profile works without knowing
 * the league ("all"); the season numbers then come from ESPN's summary.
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
          <div className="pp-card">
            <PlayerCard key={card.id} card={card} year={birthYear(data?.profile)} leagueSlug={league || 'all'} season={season} asPage />
          </div>
        )}
      </div>
    </div>
  );
}
