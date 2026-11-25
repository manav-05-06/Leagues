import { useState, useEffect, useMemo, useRef, lazy, Suspense } from "react";
import { Routes, Route, useParams, useSearchParams, useNavigate } from "react-router-dom";
import { Toaster, toast } from "react-hot-toast";
import TopBar from "./components/layout/TopBar";
import BottomTabs from "./components/layout/BottomTabs";
import MatchList from "./components/MatchList";
import StatusFilter from "./components/matches/StatusFilter.jsx";
import FeaturedMatch from "./components/matches/FeaturedMatch.jsx";
import EmptyDay from "./components/matches/EmptyDay.jsx";
import { pickFeatured } from "./ui/matchFormat.js";
import LeagueChips from "./components/layout/LeagueChips.jsx";
import LeaguePickerSheet from "./components/layout/LeaguePickerSheet.jsx";
import LeagueTable from "./components/LeagueTable";
import PlayerSearch from "./components/PlayerSearch";
import DateStrip from "./components/layout/DateStrip.jsx";
import { toIsoDateKey, shiftDate, parseDate } from "./ui/dateStrip.js";
import { isTodayKey } from "./api.js";
import SiteFooter from "./components/SiteFooter";
import NotFound from "./components/NotFound";
import LivePage from "./pages/LivePage";
import { useMatches, useTodayMatches, useFavoriteMatches } from "./hooks/useMatches";
import { Star } from "lucide-react";
import SkeletonCard from "./components/SkeletonCard";
import { useAppStore } from './store';
import { useShallow } from 'zustand/react/shallow';
import { fromUrlName, LEAGUE_SEO_DATA } from './seo/leagues.js';
import { ALL_LEAGUES } from './constants/leagues.js';
import { useDocumentHead } from './hooks/useDocumentHead.js';

const MatchDetailModal = lazy(() => import("./components/MatchDetailModal"));
const PlayerProfileModal = lazy(() => import("./components/PlayerProfileModal"));
const ReplayPage = lazy(() => import("./components/replay/ReplayPage"));
const TacticsBoard = lazy(() => import("./components/tactics/TacticsBoard"));
const TeamPage = lazy(() => import("./pages/TeamPage"));
const AboutPage = lazy(() => import("./pages/AboutPage"));
function MatchesLayout({
  matches,
  loading,
  isPlaceholderData,
  isError,
  error,
  refetch,
  failedLeagues,
  selectedLeague,
  selectedSeason,
  selectedDate,
  onDateChange,
  onSeasonChange,
  onMatchSelect,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const setSelectedSeason = useAppStore((s) => s.setSelectedSeason);
  const touchStartRef = useRef(null);

  const handlePointerDown = (e) => {
    if (selectedLeague !== 'all' || !onDateChange) return;
    if (e.target.closest('.league-chips-container, .date-strip-container, input, button, select, a, textarea')) {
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
  const { statusFilter, setStatusFilter } = useAppStore(
    useShallow((s) => ({
      statusFilter: s.statusFilter,
      setStatusFilter: s.setStatusFilter,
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

  const filteredMatches = useMemo(() => {
    if (statusFilter !== "all") {
      return matches.filter((m) => m.status === statusFilter);
    }
    return matches;
  }, [matches, statusFilter]);

  const statusCounts = useMemo(() => ({
    all: matches.length,
    live: matches.filter((m) => m.status === "live").length,
    upcoming: matches.filter((m) => m.status === "upcoming").length,
    finished: matches.filter((m) => m.status === "finished").length,
  }), [matches]);

  // One big card at the top of the day view (G5.6); not in league view.
  const featuredMatch = useMemo(() => {
    if (selectedLeague !== 'all' || statusFilter !== 'all') return null;
    return pickFeatured(matches, new Date());
  }, [matches, selectedLeague, statusFilter]);

  if (loading) {
    return (
      <div className="content-layout">
        <div className="match-grid">
          {[...Array(8)].map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="content-layout">
        <div 
          className="error-state-card" 
          style={{ 
            textAlign: 'center', 
            padding: '3rem 1.5rem', 
            margin: '2rem auto', 
            maxWidth: '480px', 
            background: 'var(--pitch-card, #1a1a24)', 
            border: '1px solid var(--accent-danger, #ff3366)', 
            borderRadius: '16px' 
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
              borderRadius: '24px',
              background: 'var(--accent-primary, #00ff87)',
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
      </div>
    );
  }

  return (
    <div className="content-layout">
      {failedLeagues.length > 0 && (
        <div style={{
          padding: '0.75rem 1.2rem',
          borderRadius: '12px',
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
              borderRadius: '6px',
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

      {/* League Chips */}
      <LeagueChips onMoreClick={() => setPickerOpen(true)} />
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
            <select
              value={selectedSeason}
              onChange={(e) =>
                onSeasonChange ? onSeasonChange(e.target.value) : setSelectedSeason(e.target.value)
              }
              className="season-select-styled"
              aria-label="Select season"
            >
              <option value="2026">2026-27 Season</option>
              <option value="2025">2025-26 Season</option>
              <option value="2024">2024-25 Season</option>
              <option value="2023">2023-24 Season</option>
              <option value="2022">2022-23 Season</option>
            </select>
          </div>
        </div>
      )}

      {/* Segmented Status Filter (G5) */}
      <StatusFilter
        statusFilter={statusFilter}
        onStatusChange={setStatusFilter}
        counts={statusCounts}
      />

      <div
        className={`matches-view-layout ${isPlaceholderData ? "is-loading-day" : ""}`}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      >
        <div className="matches-main-column">
          {featuredMatch && (
            <FeaturedMatch match={featuredMatch} onMatchClick={onMatchSelect} />
          )}
          {filteredMatches.length === 0 ? (
            <EmptyDay
              mode={selectedLeague === 'all' ? 'day' : 'league'}
              statusFilter={statusFilter}
              selectedDate={selectedDate}
              onDateChange={selectedLeague === 'all' ? onDateChange : undefined}
            />
          ) : (
            <MatchList
              matches={filteredMatches}
              onMatchClick={onMatchSelect}
              groupByLeague={selectedLeague === 'all'}
            />
          )}
        </div>
      </div>
    </div>
  );
}

// 1. Home Route (/)
function HomeRoute(props) {
  const [searchParams, setSearchParams] = useSearchParams();
  const dateParam = searchParams.get('date');
  const setSelectedLeague = useAppStore((s) => s.setSelectedLeague);
  const setSelectedDate = useAppStore((s) => s.setSelectedDate);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  useEffect(() => {
    setSelectedLeague('all');
    setActiveTab('matches');
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      setSelectedDate(dateParam);
    }
  }, [dateParam, setSelectedLeague, setSelectedDate, setActiveTab]);

  useDocumentHead({ kind: 'home', hasDateQuery: Boolean(dateParam) });

  const handleDateChange = (newDate) => {
    const isoDate = toIsoDateKey(newDate);
    setSelectedDate(isoDate);
    if (isTodayKey(isoDate)) {
      const next = new URLSearchParams(searchParams);
      next.delete('date');
      setSearchParams(next, { replace: true });
    } else {
      setSearchParams({ date: isoDate }, { replace: true });
    }
  };

  return (
    <MatchesLayout
      {...props}
      selectedLeague="all"
      onDateChange={handleDateChange}
    />
  );
}

// 2. League Matches Route (/league/:leagueName)
function LeagueMatchesRoute(props) {
  const { leagueName } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const setSelectedLeague = useAppStore((s) => s.setSelectedLeague);
  const setSelectedSeason = useAppStore((s) => s.setSelectedSeason);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const espnSlug = fromUrlName(leagueName) || (LEAGUE_SEO_DATA[leagueName] ? leagueName : null);

  useEffect(() => {
    if (espnSlug) {
      setSelectedLeague(espnSlug);
      setActiveTab('matches');
      const seasonParam = searchParams.get('season');
      if (seasonParam) {
        setSelectedSeason(seasonParam);
      }
    }
  }, [espnSlug, searchParams, setSelectedLeague, setSelectedSeason, setActiveTab]);

  useDocumentHead(
    espnSlug
      ? {
          kind: 'league',
          espnSlug,
          name: LEAGUE_SEO_DATA[espnSlug]?.name,
          season: props.selectedSeason,
        }
      : null
  );

  const handleSeasonChange = (season) => {
    setSelectedSeason(season);
    const next = new URLSearchParams(searchParams);
    next.set('season', season);
    setSearchParams(next, { replace: true });
  };

  if (!espnSlug) {
    return <NotFound />;
  }

  return (
    <MatchesLayout
      {...props}
      selectedLeague={espnSlug}
      onSeasonChange={handleSeasonChange}
    />
  );
}

// 3. League Table Route (/league/:leagueName/table)
function LeagueTableRoute({ matches }) {
  const { leagueName } = useParams();
  const [searchParams] = useSearchParams();
  const setSelectedLeague = useAppStore((s) => s.setSelectedLeague);
  const setSelectedSeason = useAppStore((s) => s.setSelectedSeason);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const selectedSeason = useAppStore((s) => s.selectedSeason);

  const espnSlug = fromUrlName(leagueName) || (LEAGUE_SEO_DATA[leagueName] ? leagueName : null);

  useEffect(() => {
    if (espnSlug) {
      setSelectedLeague(espnSlug);
      setActiveTab('standings');
      const seasonParam = searchParams.get('season');
      if (seasonParam) {
        setSelectedSeason(seasonParam);
      }
    }
  }, [espnSlug, searchParams, setSelectedLeague, setSelectedSeason, setActiveTab]);

  useDocumentHead(
    espnSlug
      ? {
          kind: 'table',
          espnSlug,
          name: LEAGUE_SEO_DATA[espnSlug]?.name,
          season: selectedSeason,
        }
      : null
  );

  if (!espnSlug) {
    return <NotFound />;
  }

  return (
    <div className="content-layout">
      <LeagueTable matches={matches} />
    </div>
  );
}

// 4. Match Route (/match/:id or /match/:id/:slug)
function MatchModalRoute({ matches, todayMatches, onPlayerSelect, ...layoutProps }) {
  const { id } = useParams();
  const navigate = useNavigate();

  const activeMatch = useMemo(() => {
    const foundToday = todayMatches.find((m) => String(m.id) === String(id));
    if (foundToday) return foundToday;
    const foundInMatches = matches.find((m) => String(m.id) === String(id));
    if (foundInMatches) return foundInMatches;
    return { id };
  }, [id, todayMatches, matches]);

  const handleClose = () => {
    if (window.history.state && window.history.state.idx > 0) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  return (
    <>
      <MatchesLayout
        {...layoutProps}
        matches={matches}
        onMatchSelect={() => {}}
        onPlayerSelect={onPlayerSelect}
      />
      <Suspense fallback={null}>
        <MatchDetailModal
          match={activeMatch}
          onClose={handleClose}
          onPlayerClick={(pid, teamId, leagueSlug) =>
            onPlayerSelect({ id: pid, teamId, leagueSlug })
          }
        />
      </Suspense>
    </>
  );
}

// 5. Tactics Route (/tactics)
function TacticsRoute() {
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  useEffect(() => {
    setActiveTab('tactics');
  }, [setActiveTab]);

  useDocumentHead({ kind: 'static', page: 'tactics' });

  return (
    <Suspense
      fallback={
        <div className="content-layout" style={{ minHeight: 450, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="replay-spinner" />
        </div>
      }
    >
      <TacticsBoard />
    </Suspense>
  );
}

// 6. Replay Route (/replay)
function ReplayRoute() {
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  useEffect(() => {
    setActiveTab('replay');
  }, [setActiveTab]);

  useDocumentHead({ kind: 'static', page: 'replay' });

  return (
    <Suspense
      fallback={
        <div className="content-layout" style={{ minHeight: 450, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="replay-spinner" />
        </div>
      }
    >
      <ReplayPage />
    </Suspense>
  );
}

// 7. Live Route (/live)
function LiveRoute() {
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  useEffect(() => {
    setActiveTab('live');
  }, [setActiveTab]);

  return <LivePage />;
}

// 8. Players Route (/players)
function PlayersRoute({ onPlayerSelect }) {
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  useEffect(() => {
    setActiveTab('players');
  }, [setActiveTab]);

  useDocumentHead({ kind: 'static', page: 'players' });

  return (
    <div className="content-layout">
      <PlayerSearch
        onPlayerSelect={(id, teamId, leagueSlug) =>
          onPlayerSelect({ id, teamId, leagueSlug })
        }
      />
    </div>
  );
}

// 9. Saved Route (/saved)
function SavedRoute({ favoriteMatches, loadingFavorites, onMatchSelect }) {
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  useEffect(() => {
    setActiveTab('saved');
  }, [setActiveTab]);

  useDocumentHead({ kind: 'static', page: 'saved' });

  return (
    <div className="content-layout" style={{ padding: '2rem 1rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '10px' }}>
        <h1 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, fontSize: '1.5rem', fontWeight: 700 }}>
          <Star size={22} fill="#ffd700" color="#ffd700" />
          Saved matches
        </h1>
        <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
          Showing <span style={{ color: 'var(--text-main)', fontWeight: 600 }}>{favoriteMatches.length}</span> saved {favoriteMatches.length === 1 ? 'match' : 'matches'}
        </div>
      </div>

      {loadingFavorites ? (
        <div className="match-grid">
          {[...Array(4)].map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : favoriteMatches.length === 0 ? (
        <div style={{
          textAlign: 'center',
          padding: '3rem 1.5rem',
          background: 'var(--pitch-card, #1a1a24)',
          borderRadius: 'var(--radius-m)',
          border: '1px solid var(--glass-border-subtle)'
        }}>
          <p style={{ color: 'var(--text-main)', fontSize: '1.1rem', fontWeight: 600, marginBottom: '0.5rem' }}>
            No saved matches yet.
          </p>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', margin: 0 }}>
            Click the star icon on any match to save it here.
          </p>
        </div>
      ) : (
        <MatchList
          matches={favoriteMatches}
          onMatchClick={onMatchSelect}
          isFlat={true}
        />
      )}
    </div>
  );
}

function App() {
  const navigate = useNavigate();

  // 1. Get our UI state from Zustand with shallow selector
  const {
    selectedLeague, selectedSeason, selectedDate, selectedPlayer,
    activeTab, favorites,
    setSelectedDate, setSelectedPlayer, setSelectedMatch,
  } = useAppStore(
    useShallow((state) => ({
      selectedLeague: state.selectedLeague,
      selectedSeason: state.selectedSeason,
      selectedDate: state.selectedDate,
      selectedPlayer: state.selectedPlayer,
      activeTab: state.activeTab,
      favorites: state.favorites,
      setSelectedDate: state.setSelectedDate,
      setSelectedPlayer: state.setSelectedPlayer,
      setSelectedMatch: state.setSelectedMatch,
    }))
  );

  // 2. Fetch matches using centralized React Query hooks
  const { data: matchesData, isLoading: loading, isPlaceholderData, isError, error, refetch } = useMatches({
    league: selectedLeague,
    season: selectedSeason,
    dateKey: selectedDate,
  });

  const matches = useMemo(() => matchesData?.matches ?? [], [matchesData]);
  const failedLeagues = useMemo(() => matchesData?.failedLeagues ?? [], [matchesData]);

  // Shared cached query for today's matches worldwide
  const { data: todayData } = useTodayMatches();
  const todayMatches = useMemo(() => todayData?.matches ?? [], [todayData]);

  // Load favorite matches dynamically by ID across all competitions
  const { matches: favoriteMatches, isLoading: loadingFavorites } = useFavoriteMatches(favorites);

  // Apply dynamic theme to body using classList based on selected league
  useEffect(() => {
    const cleanSlug = (selectedLeague || 'all').replace(/[^a-z0-9]/gi, "").toLowerCase();
    const newThemeClass = `theme-${cleanSlug}`;
    
    const existingThemeClasses = Array.from(document.body.classList).filter(c => c.startsWith('theme-'));
    existingThemeClasses.forEach(c => document.body.classList.remove(c));

    document.body.classList.add(newThemeClass);

    return () => {
      document.body.classList.remove(newThemeClass);
    };
  }, [selectedLeague]);

  // Hash Redirects: #replay -> /replay; /#tactics -> /tactics#tactics
  useEffect(() => {
    if (window.location.hash === '#replay') {
      navigate('/replay', { replace: true });
    } else if (window.location.pathname === '/' && window.location.hash.startsWith('#tactics')) {
      navigate(`/tactics${window.location.hash}`, { replace: true });
    }
  }, [navigate]);

  // Goal Notification Watcher (watching today's live matches worldwide)
  const prevMatchesRef = useRef();
  useEffect(() => {
    if (prevMatchesRef.current && todayMatches.length > 0) {
      todayMatches.forEach((match) => {
        if (match.status === 'live') {
          const prevMatch = prevMatchesRef.current.find((m) => m.id === match.id);
          if (prevMatch && prevMatch.status === 'live') {
            const homeScore = parseInt(match.score?.home || 0, 10);
            const prevHomeScore = parseInt(prevMatch.score?.home || 0, 10);
            const awayScore = parseInt(match.score?.away || 0, 10);
            const prevAwayScore = parseInt(prevMatch.score?.away || 0, 10);
            
            if (homeScore > prevHomeScore) {
              toast.success(`GOAL! ${match.homeTeam?.name || 'Home team'} scored!`, { 
                icon: '⚽', 
                style: { background: '#1e1e24', color: '#fff', border: '1px solid var(--accent-primary)' } 
              });
            }
            if (awayScore > prevAwayScore) {
              toast.success(`GOAL! ${match.awayTeam?.name || 'Away team'} scored!`, { 
                icon: '⚽', 
                style: { background: '#1e1e24', color: '#fff', border: '1px solid var(--accent-secondary)' } 
              });
            }
          }
        }
      });
    }
    prevMatchesRef.current = todayMatches;
  }, [todayMatches]);

  const liveMatchesCount = useMemo(() => {
    return todayMatches.filter((m) => m.status === "live").length;
  }, [todayMatches]);

  const commonProps = {
    matches,
    loading,
    isPlaceholderData,
    isError,
    error,
    refetch,
    failedLeagues,
    selectedLeague,
    selectedSeason,
    selectedDate,
    onDateChange: setSelectedDate,
    activeTab,
    favoriteMatches,
    loadingFavorites,
    onPlayerSelect: setSelectedPlayer,
  };

  return (
    <div className="app-container">
      <Toaster position="top-right" reverseOrder={false} />
      <TopBar liveCount={liveMatchesCount} />

      <main className="main-content">
        <Routes>
          <Route path="/" element={<HomeRoute {...commonProps} />} />
          <Route path="/league/:leagueName" element={<LeagueMatchesRoute {...commonProps} />} />
          <Route path="/league/:leagueName/table" element={<LeagueTableRoute matches={matches} />} />
          <Route
            path="/match/:id"
            element={
              <MatchModalRoute
                {...commonProps}
                todayMatches={todayMatches}
              />
            }
          />
          <Route
            path="/match/:id/:slug"
            element={
              <MatchModalRoute
                {...commonProps}
                todayMatches={todayMatches}
              />
            }
          />
          <Route path="/team/:id" element={<TeamPage />} />
          <Route path="/team/:id/:slug" element={<TeamPage />} />
          <Route path="/live" element={<LiveRoute />} />
          <Route path="/players" element={<PlayersRoute onPlayerSelect={setSelectedPlayer} />} />
          <Route
            path="/saved"
            element={
              <SavedRoute
                favoriteMatches={favoriteMatches}
                loadingFavorites={loadingFavorites}
                onMatchSelect={setSelectedMatch}
              />
            }
          />
          <Route path="/tactics" element={<TacticsRoute />} />
          <Route path="/replay" element={<ReplayRoute />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>

      <SiteFooter />
      <BottomTabs liveCount={liveMatchesCount} />

      <Suspense fallback={null}>
        {selectedPlayer && (
          <PlayerProfileModal
            playerId={selectedPlayer.id}
            teamId={selectedPlayer.teamId}
            leagueSlug={selectedPlayer.leagueSlug}
            season={selectedSeason}
            onClose={() => setSelectedPlayer(null)}
          />
        )}
      </Suspense>
    </div>
  );
}

export default App;
