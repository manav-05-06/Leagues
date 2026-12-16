// Pages and popups loaded only when first needed, so they stay out of the first download.
import { lazy } from "react";

export const MatchDetailModal = lazy(() => import("../components/MatchDetailModal"));
export const PlayerProfileModal = lazy(() => import("../components/PlayerProfileModal"));
export const ReplayPage = lazy(() => import("../components/replay/ReplayPage"));
export const TacticsBoard = lazy(() => import("../components/tactics/TacticsBoard"));
export const TeamPage = lazy(() => import("../pages/TeamPage"));
export const AboutPage = lazy(() => import("../pages/AboutPage"));
export const PrivacyPage = lazy(() => import("../pages/PrivacyPage"));
export const FeedbackPage = lazy(() => import("../pages/FeedbackPage"));
export const AccuracyPage = lazy(() => import("../pages/AccuracyPage"));
export const StatsPage = lazy(() => import("../pages/StatsPage"));
export const PredictionsPage = lazy(() => import("../pages/PredictionsPage"));
export const GuessPage = lazy(() => import("../pages/GuessPage"));
export const ComparePage = lazy(() => import("../pages/ComparePage"));
export const BallonDorPage = lazy(() => import("../pages/BallonDorPage"));
export const PlayerPage = lazy(() => import("../pages/PlayerPage"));
// Not needed for the home page, so kept out of the first download.
export const LeagueTable = lazy(() => import("../components/LeagueTable"));
export const PlayerSearch = lazy(() => import("../components/PlayerSearch"));
export const SavedPage = lazy(() => import("../pages/SavedPage"));
export const LivePage = lazy(() => import("../pages/LivePage"));

/** Full-height spinner while a page's code downloads. */
// Fills the screen so the footer starts below it and doesn't jump when the page arrives.
export function PageLoading() {
  return (
    <div className="content-layout" style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div className="replay-spinner" />
    </div>
  );
}
