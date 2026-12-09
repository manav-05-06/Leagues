// Routes built on the fixtures layout: home, a league's matches, a league's table/stats, and a match popup.
import { useEffect, useMemo, Suspense } from "react";
import { useParams, useSearchParams, useNavigate } from "react-router-dom";
import ErrorBoundary from "../components/ErrorBoundary.jsx";
import { toIsoDateKey } from "../ui/dateStrip.js";
import { isTodayKey } from "../api.js";
import NotFound from "../components/NotFound";
import { useAppStore } from "../store";
import { fromUrlName, LEAGUE_SEO_DATA } from "../seo/leagues.js";
import { useDocumentHead } from "../hooks/useDocumentHead.js";
import { paths } from "../routes.js";
import MatchesLayout from "./MatchesLayout.jsx";
import { MatchDetailModal, LeagueTable } from "./lazyPages.jsx";

// 1. Home Route (/)
export function HomeRoute(props) {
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
export function LeagueMatchesRoute(props) {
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
export function LeagueTableRoute({ onPlayerSelect, view = 'table' }) {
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
export function MatchModalRoute({ matches, todayMatches, onPlayerSelect, ...layoutProps }) {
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
