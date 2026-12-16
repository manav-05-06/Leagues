// The fixtures layout shared by the home, league and match routes: date strip, league chips, filters and the match list.
import { useState, useMemo, useRef, lazy, Suspense } from "react";
import MatchList from "../components/MatchList";
import StatusFilter from "../components/matches/StatusFilter.jsx";
import TeamFilter from "../components/matches/TeamFilter.jsx";
import { teamsInMatches, filterByTeam } from "../ui/teamFilter.js";
import { seasonOptions } from "../ui/seasons.js";
import FeaturedMatch from "../components/matches/FeaturedMatch.jsx";
import MyTeams from "../components/home/MyTeams.jsx";
import Select from '../components/form/Select.jsx';
import EmptyDay from "../components/matches/EmptyDay.jsx";
import ScoresDelayedNote from "../components/matches/ScoresDelayedNote.jsx";
import { pickFeatured, topMatches } from "../ui/matchFormat.js";
import TopMatches from "../components/matches/TopMatches.jsx";
import LeagueChips from "../components/layout/LeagueChips.jsx";
import MatchesShell from "../components/layout/MatchesShell.jsx";
import LeaguePickerSheet from "../components/layout/LeaguePickerSheet.jsx";
import DateStrip from "../components/layout/DateStrip.jsx";
import { shiftDate, parseDate } from "../ui/dateStrip.js";
import { useDayStandings } from "../hooks/useMatches";
import { useMediaQuery, WIDE } from "../hooks/useMediaQuery.js";
import { buildRankIndex, RANKED_LEAGUE_IDS } from "../ui/importance.js";
import SkeletonCard from "../components/SkeletonCard";
import { useAppStore } from "../store";
import { useShallow } from "zustand/react/shallow";
import { LEAGUE_SEO_DATA } from "../seo/leagues.js";
import { ALL_LEAGUES } from "../constants/leagues.js";

// The picked team's panel: only loaded once a team is picked.
const TeamPanel = lazy(() => import("../components/matches/TeamPanel.jsx"));

export default function MatchesLayout({
  matches,
  loading,
  isPlaceholderData,
  isError,
  error,
  refetch,
  failedLeagues,
  scoresBehind = false,
  scoresAt = null,
  selectedLeague,
  selectedSeason,
  selectedDate,
  onDateChange,
  onSeasonChange,
  onMatchSelect,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const wide = useMediaQuery(WIDE);
  const setSelectedSeason = useAppStore((s) => s.setSelectedSeason);
  const followedTeams = useAppStore((s) => s.followedTeams);
  const followedIds = useMemo(() => followedTeams.map((t) => t.id), [followedTeams]);
  const touchStartRef = useRef(null);

  const handlePointerDown = (e) => {
    if (selectedLeague !== 'all' || !onDateChange) return;
    // React passes on swipes inside popups opened from here: those aren't for the list.
    if (!e.currentTarget.contains(e.target)) return;
    if (e.target.closest('.league-chips-container, .date-strip-wrap, .team-panel, input, button, select, a, textarea')) {
      return;
    }
    touchStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e) => {
    if (!touchStartRef.current || selectedLeague !== 'all' || !onDateChange) return;
    const deltaX = e.clientX - touchStartRef.current.x;
    const deltaY = e.clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (Math.abs(deltaX) > 60 && Math.abs(deltaX) > 1.5 * Math.abs(deltaY)) {
      if (deltaX < 0) {
        onDateChange(shiftDate(selectedDate, 1));
      } else {
        onDateChange(shiftDate(selectedDate, -1));
      }
    }
  };

  const handlePointerCancel = () => {
    touchStartRef.current = null;
  };
  const { statusFilter, setStatusFilter, teamFilter, setTeamFilter, teamQuery, setTeamQuery } = useAppStore(
    useShallow((s) => ({
      statusFilter: s.statusFilter,
      setStatusFilter: s.setStatusFilter,
      teamFilter: s.teamFilter,
      setTeamFilter: s.setTeamFilter,
      teamQuery: s.teamQuery,
      setTeamQuery: s.setTeamQuery,
    }))
  );

  const currentLeague = useMemo(() => {
    if (selectedLeague === 'all') return null;
    return (
      ALL_LEAGUES.find((l) => l.id === selectedLeague) || {
        id: selectedLeague,
        name: LEAGUE_SEO_DATA[selectedLeague]?.name || selectedLeague,
        logo: null,
      }
    );
  }, [selectedLeague]);

  // Team filter first, then the status tabs (so their counts are for the chosen team).
  const teams = useMemo(() => teamsInMatches(matches), [matches]);
  const teamFiltering = Boolean(teamFilter || teamQuery.trim());
  const teamMatches = useMemo(
    () => filterByTeam(matches, { teamId: teamFilter?.id, query: teamQuery }),
    [matches, teamFilter, teamQuery]
  );
  // The picked team's panel, with its crest from the list until its own details load.
  const panelTeam = useMemo(() => (
    teamFilter && !isError
      ? { ...teamFilter, logo: teams.find((t) => t.id === teamFilter.id)?.logo || null }
      : null
  ), [teamFilter, teams, isError]);

  const filteredMatches = useMemo(() => {
    if (statusFilter !== "all") {
      return teamMatches.filter((m) => m.status === statusFilter);
    }
    return teamMatches;
  }, [teamMatches, statusFilter]);

  const statusCounts = useMemo(() => ({
    all: teamMatches.length,
    live: teamMatches.filter((m) => m.status === "live").length,
    upcoming: teamMatches.filter((m) => m.status === "upcoming").length,
    finished: teamMatches.filter((m) => m.status === "finished").length,
  }), [teamMatches]);

  // Importance inputs: followed teams plus today's table positions (G5.6).
  const dayStandings = useDayStandings(selectedLeague === 'all' ? matches : [], RANKED_LEAGUE_IDS);
  const standingsKey = Object.keys(dayStandings).sort().join(',');
  const ranks = useMemo(() => buildRankIndex(dayStandings), [standingsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const importanceCtx = useMemo(() => ({ followedIds, ranks }), [followedIds, ranks]);

  // One big card at the top of the day view (G5.6); not in league view.
  const featuredMatch = useMemo(() => {
    if (selectedLeague !== 'all' || statusFilter !== 'all' || teamFiltering) return null;
    return pickFeatured(matches, new Date(), importanceCtx);
  }, [matches, selectedLeague, statusFilter, teamFiltering, importanceCtx]);

  // The day's other big games, under the featured card (day view only).
  const topDayMatches = useMemo(() => {
    if (!featuredMatch) return [];
    return topMatches(matches, importanceCtx, { exclude: featuredMatch, limit: 3 });
  }, [matches, featuredMatch, importanceCtx]);

  if (loading) {
    return (
      <MatchesShell league={selectedLeague} season={selectedSeason}>
        <div className="content-layout">
          <div className="match-grid">
            {[...Array(8)].map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        </div>
      </MatchesShell>
    );
  }

  // Loading failed: the card takes the list's place, but the league chips,
  // date strip and filters stay so you can still move around.
  const errorCard = isError ? (
        <div 
          className="error-state-card" 
          style={{ 
            textAlign: 'center', 
            padding: '3rem 1.5rem', 
            margin: '2rem auto', 
            maxWidth: '480px', 
            background: 'var(--pitch-card, #1a1a24)', 
            border: '1px solid var(--accent-danger, #ff3366)', 
            borderRadius: 'var(--radius-m)' 
          }}
        >
          <p style={{ color: 'var(--accent-danger, #ff3366)', fontSize: '1.2rem', fontWeight: 700, marginBottom: '0.5rem' }}>
            Unable to load matches
          </p>
          <p style={{ color: 'var(--text-muted, #a0aec0)', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
            {error?.message || "There was a problem loading match data from ESPN."}
          </p>
          <button 
            onClick={() => refetch()}
            className="retry-btn"
            style={{
              padding: '0.65rem 1.8rem',
              borderRadius: 'var(--radius-m)',
              background: 'var(--accent-primary, #f5d90a)',
              color: '#000',
              fontWeight: 700,
              border: 'none',
              cursor: 'pointer',
              fontSize: '0.95rem'
            }}
          >
            Retry
          </button>
        </div>
  ) : null;

  return (
    <MatchesShell league={selectedLeague} season={selectedSeason} aside={!panelTeam}>
    <div className="content-layout">
      {scoresBehind && !isError && <ScoresDelayedNote updatedAt={scoresAt} />}

      {failedLeagues.length > 0 && (
        <div style={{
          padding: '0.75rem 1.2rem',
          borderRadius: 'var(--radius-m)',
          background: 'rgba(255, 184, 0, 0.1)',
          border: '1px solid rgba(255, 184, 0, 0.3)',
          color: '#ffb800',
          fontSize: '0.88rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          flexWrap: 'wrap',
          marginBottom: '1.5rem'
        }}>
          <span>⚠️ Some competitions couldn&apos;t load ({failedLeagues.map(l => l.name).join(', ')})</span>
          <button 
            onClick={() => refetch()}
            style={{
              background: 'none',
              border: '1px solid #ffb800',
              color: '#ffb800',
              borderRadius: 'var(--radius-m)',
              padding: '3px 10px',
              cursor: 'pointer',
              fontSize: '0.8rem',
              fontWeight: 600
            }}
          >
            Retry
          </button>
        </div>
      )}

      {/* One <h1> per page: the day view's heading is visually hidden */}
      {selectedLeague === 'all' && (
        <h1 className="sr-only">
          Football matches on{' '}
          {parseDate(selectedDate).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
        </h1>
      )}

      {/* League chips (wide screens have every competition down the side instead) */}
      {!wide && <LeagueChips onMoreClick={() => setPickerOpen(true)} />}
      {/* Date Strip (only for All Matches view) */}
      {selectedLeague === 'all' && (
        <DateStrip
          selectedDate={selectedDate}
          onDateChange={onDateChange}
          isPlaceholderData={isPlaceholderData}
        />
      )}
      {/* League Picker Sheet */}
      <LeaguePickerSheet isOpen={pickerOpen} onClose={() => setPickerOpen(false)} />

      {/* League Header (League View Only) */}
      {selectedLeague !== 'all' && currentLeague && (
        <div className="league-page-header">
          <div className="league-page-header-info">
            {currentLeague.logo ? (
              <img
                src={currentLeague.logo}
                alt=""
                className="league-page-header-logo"
                width={28}
                height={28}
                loading="lazy"
              />
            ) : (
              <span className="league-page-header-icon" aria-hidden="true">
                {currentLeague.icon || '🏆'}
              </span>
            )}
            <h1 className="league-page-header-title">{currentLeague.name}</h1>
          </div>
          <div className="league-page-header-actions">
            <Select
              value={selectedSeason}
              onChange={(e) =>
                onSeasonChange ? onSeasonChange(e.target.value) : setSelectedSeason(e.target.value)
              }
              aria-label="Select season"
            >
              {seasonOptions(selectedLeague, { selected: selectedSeason }).map((s) => (
                <option key={s.value} value={s.value}>{s.label} Season</option>
              ))}
            </Select>
          </div>
        </div>
      )}

      {/* Followed teams, before the day's matches (not affected by the status filter) */}
      {selectedLeague === 'all' && <MyTeams />}

      {/* Team search and team list (hidden while there is nothing to filter) */}
      {!isError && (teams.length > 1 || teamFiltering) && (
        <TeamFilter
          teams={teams}
          teamFilter={teamFilter}
          teamQuery={teamQuery}
          onTeamChange={setTeamFilter}
          onQueryChange={setTeamQuery}
          shownCount={filteredMatches.length}
          totalCount={matches.length}
        />
      )}

      {/* Segmented Status Filter (G5) */}
      <StatusFilter
        statusFilter={statusFilter}
        onStatusChange={setStatusFilter}
        counts={statusCounts}
      />

      <div
        className={`matches-view-layout ${isPlaceholderData ? "is-loading-day" : ""} ${panelTeam ? "has-team-panel" : ""}`}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      >
        <div className="matches-main-column">
          {errorCard}
          {!errorCard && featuredMatch && (
            <FeaturedMatch match={featuredMatch} onMatchClick={onMatchSelect} ctx={importanceCtx} />
          )}
          {!errorCard && <TopMatches matches={topDayMatches} ctx={importanceCtx} onMatchClick={onMatchSelect} />}
          {errorCard ? null : filteredMatches.length === 0 ? (
            <EmptyDay
              mode={selectedLeague === 'all' ? 'day' : 'league'}
              statusFilter={statusFilter}
              selectedDate={selectedDate}
              onDateChange={selectedLeague === 'all' ? onDateChange : undefined}
              teamLabel={teamFiltering && matches.length > 0 ? (teamFilter?.name || `“${teamQuery.trim()}”`) : null}
              onClearTeam={() => { setTeamFilter(null); setTeamQuery(''); }}
            />
          ) : (
            <MatchList
              matches={filteredMatches}
              onMatchClick={onMatchSelect}
              groupByLeague={selectedLeague === 'all'}
              importanceCtx={importanceCtx}
              maxColumns={panelTeam ? 2 : undefined}
            />
          )}
        </div>
        {panelTeam && (
          <Suspense fallback={null}>
            <TeamPanel team={panelTeam} onClose={() => setTeamFilter(null)} />
          </Suspense>
        )}
      </div>
    </div>
    </MatchesShell>
  );
}
