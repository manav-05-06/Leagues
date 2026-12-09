import { useState, useEffect, useMemo, useRef, lazy, Suspense } from "react";
import { Routes, Route, useParams, useSearchParams, useNavigate, useLocation } from "react-router-dom";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import { Toaster } from "react-hot-toast";
import { useMatchAlerts } from "./hooks/useMatchAlerts.jsx";
import TopBar from "./components/layout/TopBar";
import BottomTabs from "./components/layout/BottomTabs";
import MatchList from "./components/MatchList";
import StatusFilter from "./components/matches/StatusFilter.jsx";
import FeaturedMatch from "./components/matches/FeaturedMatch.jsx";
import MyTeams from "./components/home/MyTeams.jsx";
import EmptyDay from "./components/matches/EmptyDay.jsx";
import { pickFeatured, topMatches } from "./ui/matchFormat.js";
import TopMatches from "./components/matches/TopMatches.jsx";
import LeagueChips from "./components/layout/LeagueChips.jsx";
import LeaguePickerSheet from "./components/layout/LeaguePickerSheet.jsx";
import DateStrip from "./components/layout/DateStrip.jsx";
import { toIsoDateKey, shiftDate, parseDate } from "./ui/dateStrip.js";
import { isTodayKey } from "./api.js";
import SiteFooter from "./components/SiteFooter";
import NotFound from "./components/NotFound";
import { useMatches, useTodayMatches, useFavoriteMatches, useDayStandings } from "./hooks/useMatches";
import { buildRankIndex, RANKED_LEAGUE_IDS } from "./ui/importance.js";
import SkeletonCard from "./components/SkeletonCard";
import { useAppStore } from './store';
import { useShallow } from 'zustand/react/shallow';
import { fromUrlName, LEAGUE_SEO_DATA } from './seo/leagues.js';
import { ALL_LEAGUES } from './constants/leagues.js';
import { useDocumentHead } from './hooks/useDocumentHead.js';
import { paths } from './routes.js';
import OfflineBar from './components/OfflineBar.jsx';

const MatchDetailModal = lazy(() => import("./components/MatchDetailModal"));
const PlayerProfileModal = lazy(() => import("./components/PlayerProfileModal"));
const ReplayPage = lazy(() => import("./components/replay/ReplayPage"));
const TacticsBoard = lazy(() => import("./components/tactics/TacticsBoard"));
const TeamPage = lazy(() => import("./pages/TeamPage"));
const AboutPage = lazy(() => import("./pages/AboutPage"));
const ComparePage = lazy(() => import("./pages/ComparePage"));
const PlayerPage = lazy(() => import("./pages/PlayerPage"));
// Not needed for the home page, so kept out of the first download.
const LeagueTable = lazy(() => import("./components/LeagueTable"));
const PlayerSearch = lazy(() => import("./components/PlayerSearch"));
const SavedPage = lazy(() => import("./pages/SavedPage"));
const LivePage = lazy(() => import("./pages/LivePage"));

const PAGE_LOADING = (
  <div className="content-layout" style={{ minHeight: 450, display: "flex", alignItems: "center", justifyContent: "center" }}>
    <div className="replay-spinner" />
  </div>
);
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
  const followedTeams = useAppStore((s) => s.followedTeams);
  const followedIds = useMemo(() => followedTeams.map((t) => t.id), [followedTeams]);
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

  // Importance inputs: followed teams plus today's table positions (G5.6).
  const dayStandings = useDayStandings(selectedLeague === 'all' ? matches : [], RANKED_LEAGUE_IDS);
  const standingsKey = Object.keys(dayStandings).sort().join(',');
  const ranks = useMemo(() => buildRankIndex(dayStandings), [standingsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const importanceCtx = useMemo(() => ({ followedIds, ranks }), [followedIds, ranks]);

  // One big card at the top of the day view (G5.6); not in league view.
  const featuredMatch = useMemo(() => {
    if (selectedLeague !== 'all' || statusFilter !== 'all') return null;
    return pickFeatured(matches, new Date(), importanceCtx);
  }, [matches, selectedLeague, statusFilter, importanceCtx]);

  // The day's other big games, under the featured card (day view only).
  const topDayMatches = useMemo(() => {
    if (!featuredMatch) return [];
    return topMatches(matches, importanceCtx, { exclude: featuredMatch, limit: 3 });
  }, [matches, featuredMatch, importanceCtx]);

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

      {/* Followed teams, before the day's matches (not affected by the status filter) */}
      {selectedLeague === 'all' && <MyTeams />}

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
            <FeaturedMatch match={featuredMatch} onMatchClick={onMatchSelect} ctx={importanceCtx} />
          )}
          <TopMatches matches={topDayMatches} ctx={importanceCtx} onMatchClick={onMatchSelect} />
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
              importanceCtx={importanceCtx}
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
function LeagueTableRoute({ onPlayerSelect, view = 'table' }) {
  const { leagueName } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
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

  // Old links: /league/x/table?view=stats now lives at /league/x/stats.
  useEffect(() => {
    if (espnSlug && view === 'table' && searchParams.get('view') === 'stats') {
      navigate(paths.stats(espnSlug), { replace: true });
    }
  }, [espnSlug, view, searchParams, navigate]);

  useDocumentHead(
    espnSlug
      ? {
          kind: view === 'stats' ? 'stats' : 'table',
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
      <LeagueTable view={view} onPlayerSelect={onPlayerSelect} />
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
      <ErrorBoundary variant="overlay" label="this match" onClose={handleClose}>
        <Suspense fallback={null}>
          <MatchDetailModal
            match={activeMatch}
            onClose={handleClose}
            onPlayerClick={(pid, teamId, leagueSlug) =>
              onPlayerSelect({ id: pid, teamId, leagueSlug })
            }
          />
        </Suspense>
      </ErrorBoundary>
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
function SavedRoute({ favoriteMatches, loadingFavorites }) {
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  useEffect(() => {
    setActiveTab('saved');
  }, [setActiveTab]);

  return <SavedPage matches={favoriteMatches} loading={loadingFavorites} />;
}

function App() {
  const navigate = useNavigate();
  const location = useLocation();

  // 1. Get our UI state from Zustand with shallow selector
  const {
    selectedLeague, selectedSeason, selectedDate, selectedPlayer,
    activeTab, favorites,
    setSelectedDate, setSelectedPlayer,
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

  // Alerts for followed teams and starred matches (kick-off, goals, red cards, full time).
  useMatchAlerts();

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
      <Toaster
        position="top-right"
        reverseOrder={false}
        toastOptions={{ className: "terrace-toast", style: { background: "var(--surface-2)", color: "var(--text)", border: "1px solid var(--line)", borderRadius: 6, padding: "10px 12px" } }}
      />
      <TopBar liveCount={liveMatchesCount} />

      <main className="main-content">
        <OfflineBar />
        {/* A crash in one page keeps the top bar and tabs working; navigating away retries. */}
        <ErrorBoundary variant="page" label="this page" resetKey={location.pathname}>
        <Suspense fallback={PAGE_LOADING}>
        <Routes>
          <Route path="/" element={<HomeRoute {...commonProps} />} />
          <Route path="/league/:leagueName" element={<LeagueMatchesRoute {...commonProps} />} />
          <Route path="/league/:leagueName/table" element={<LeagueTableRoute onPlayerSelect={setSelectedPlayer} />} />
          <Route path="/league/:leagueName/stats" element={<LeagueTableRoute view="stats" onPlayerSelect={setSelectedPlayer} />} />
          <Route path="/player/:id" element={<PlayerPage />} />
          <Route path="/player/:id/:slug" element={<PlayerPage />} />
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
          <Route path="/team/:id" element={<TeamPage onPlayerSelect={setSelectedPlayer} />} />
          <Route path="/team/:id/:slug" element={<TeamPage onPlayerSelect={setSelectedPlayer} />} />
          <Route path="/live" element={<LiveRoute />} />
          <Route path="/players" element={<PlayersRoute onPlayerSelect={setSelectedPlayer} />} />
          <Route path="/players/compare" element={<ComparePage onPlayerSelect={setSelectedPlayer} />} />
          <Route
            path="/saved"
            element={
              <SavedRoute
                favoriteMatches={favoriteMatches}
                loadingFavorites={loadingFavorites}
              />
            }
          />
          <Route path="/tactics" element={<TacticsRoute />} />
          <Route path="/replay" element={<ReplayRoute />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
        </ErrorBoundary>
      </main>

      <SiteFooter />
      <BottomTabs liveCount={liveMatchesCount} />

      {selectedPlayer && (
        <ErrorBoundary variant="overlay" label="this player" onClose={() => setSelectedPlayer(null)}>
          <Suspense fallback={null}>
            <PlayerProfileModal
              playerId={selectedPlayer.id}
              teamId={selectedPlayer.teamId}
              leagueSlug={selectedPlayer.leagueSlug}
              season={selectedSeason}
              onClose={() => setSelectedPlayer(null)}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}

export default App;
