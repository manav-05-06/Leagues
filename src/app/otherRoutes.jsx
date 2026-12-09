// The remaining tab routes: tactics, replay, live, players and saved.
import { useEffect, Suspense } from "react";
import { useAppStore } from "../store";
import { useDocumentHead } from "../hooks/useDocumentHead.js";
import { PageLoading, ReplayPage, TacticsBoard, PlayerSearch, SavedPage, LivePage } from "./lazyPages.jsx";

// 5. Tactics Route (/tactics)
export function TacticsRoute() {
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  useEffect(() => {
    setActiveTab('tactics');
  }, [setActiveTab]);

  useDocumentHead({ kind: 'static', page: 'tactics' });

  return (
    <Suspense fallback={<PageLoading />}>
      <TacticsBoard />
    </Suspense>
  );
}

// 6. Replay Route (/replay)
export function ReplayRoute() {
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  useEffect(() => {
    setActiveTab('replay');
  }, [setActiveTab]);

  useDocumentHead({ kind: 'static', page: 'replay' });

  return (
    <Suspense fallback={<PageLoading />}>
      <ReplayPage />
    </Suspense>
  );
}

// 7. Live Route (/live)
export function LiveRoute() {
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  useEffect(() => {
    setActiveTab('live');
  }, [setActiveTab]);

  return <LivePage />;
}

// 8. Players Route (/players)
export function PlayersRoute({ onPlayerSelect }) {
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
export function SavedRoute({ favoriteMatches, loadingFavorites }) {
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  useEffect(() => {
    setActiveTab('saved');
  }, [setActiveTab]);

  return <SavedPage matches={favoriteMatches} loading={loadingFavorites} />;
}
