import { useEffect, useMemo, Suspense } from "react";
import { Routes, Route, useNavigate, useLocation } from "react-router-dom";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import { Toaster } from "react-hot-toast";
import { useMatchAlerts } from "./hooks/useMatchAlerts.jsx";
import TopBar from "./components/layout/TopBar";
import BottomTabs from "./components/layout/BottomTabs";
import SiteFooter from "./components/SiteFooter";
import NotFound from "./components/NotFound";
import { useMatches, useLiveWindowMatches, useFavoriteMatches, useScoresCatchUp, scoresDelayed, scoresUpdatedAt } from "./hooks/useMatches";
import { useScrollToTop } from "./hooks/useScrollToTop.js";
import { useAppStore } from "./store";
import { useShallow } from "zustand/react/shallow";
import OfflineBar from "./components/OfflineBar.jsx";
import InstallNudge from "./components/InstallNudge.jsx";
import { PlayerProfileModal, TeamPage, AboutPage, ComparePage, BallonDorPage, PlayerPage, PageLoading, PrivacyPage, FeedbackPage, AccuracyPage, StatsPage, PredictionsPage, GuessPage } from "./app/lazyPages.jsx";
import { HomeRoute, LeagueMatchesRoute, LeagueTableRoute, MatchModalRoute } from "./app/matchRoutes.jsx";
import { TacticsRoute, ReplayRoute, LiveRoute, PlayersRoute, SavedRoute } from "./app/otherRoutes.jsx";

function App() {
  const navigate = useNavigate();
  const location = useLocation();
  useScrollToTop();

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
  const matchesQuery = useMatches({
    league: selectedLeague,
    season: selectedSeason,
    dateKey: selectedDate,
  });
  const { data: matchesData, isLoading: loading, isPlaceholderData, isError, error, refetch } = matchesQuery;
  // Showing an older copy of the scores (ESPN not answering): say so.
  const scoresBehind = scoresDelayed(matchesQuery);
  const scoresAt = scoresBehind ? scoresUpdatedAt(matchesQuery) : null;

  const matches = useMemo(() => matchesData?.matches ?? [], [matchesData]);
  const failedLeagues = useMemo(() => matchesData?.failedLeagues ?? [], [matchesData]);

  // Shared cached query for today's matches worldwide (plus yesterday's, so
  // matches still live after local midnight count as live)
  const { data: todayData } = useLiveWindowMatches();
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
  useScoresCatchUp(location.pathname);

  const liveMatchesCount = useMemo(() => {
    return todayMatches.filter((m) => m.status === "live").length;
  }, [todayMatches]);

  const commonProps = {
    matches,
    loading,
    isPlaceholderData,
    // Only when nothing has loaded: a failed background refresh (polled while
    // live) keeps the list on screen instead of swapping in an error card.
    isError: isError && !matchesData,
    scoresBehind,
    scoresAt,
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
        toastOptions={{ className: "terrace-toast", style: { background: "var(--surface-2)", color: "var(--text)", border: "1px solid var(--line)", borderRadius: 'var(--radius-m)', padding: "10px 12px" } }}
      />
      <TopBar liveCount={liveMatchesCount} />

      <main className="main-content">
        <OfflineBar />
        {/* A crash in one page keeps the top bar and tabs working; navigating away retries. */}
        <ErrorBoundary variant="page" label="this page" resetKey={location.pathname}>
        <Suspense fallback={<PageLoading />}>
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
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/feedback" element={<FeedbackPage />} />
          <Route path="/ballon-dor" element={<BallonDorPage />} />
          <Route path="/ballon-dor/:year" element={<BallonDorPage />} />
          <Route path="/accuracy" element={<AccuracyPage />} />
          <Route path="/predictions" element={<PredictionsPage />} />
          <Route path="/guess" element={<GuessPage key="player" kind="player" />} />
          <Route path="/guess/team" element={<GuessPage key="team" kind="team" />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
        </ErrorBoundary>
      </main>

      <SiteFooter />
      <BottomTabs liveCount={liveMatchesCount} />
      <InstallNudge />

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
