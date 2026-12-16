import { useState, useMemo, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useMatchSummary } from '../hooks/useMatches';
import { useAppStore } from '../store';
import Modal from './Modal';
import AnalyticsTab from './analytics/AnalyticsTab';
import LiveMatchView from './live/LiveMatchView';
import MatchHeader from './match/MatchHeader';
import MatchOverview from './match/MatchOverview';
import ShareButton from './ShareButton';
import { matchShareText } from '../ui/share.js';
import { trackFeature, trackOpen } from '../track.js';
import { matchFromSummary } from '../seo/normalize.js';
import { LIVE_MATCH_MS } from '../espn/scoresPolling.js';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import { paths, slugify } from '../routes.js';
import { keyMoments, scorersBySide, redCards } from '../ui/matchCentre.js';
import { featuredKits } from '../ui/kitColors.js';
import './MatchDetailModal.css';
import './match/MatchCentre.css';

// Line-ups come out about an hour before kick-off: check for them from 90
// minutes before (the shared cache keeps a match yet to start for 2 minutes).
const PREMATCH_POLL_MS = 2 * 60 * 1000;
const PREMATCH_WINDOW_MS = 90 * 60 * 1000;

const startsSoon = (competition) => {
  const kickoff = new Date(competition?.date).getTime();
  return competition?.status?.type?.state === 'pre' && Math.abs(kickoff - Date.now()) <= PREMATCH_WINDOW_MS;
};

export default function MatchDetailModal({ match, onClose, onPlayerClick }) {
  const [activeTab, setActiveTab] = useState(match?.status === 'live' ? 'live' : 'overview');
  const setActiveTabGlobal = useAppStore((s) => s.setActiveTab);
  const setTacticsSeed = useAppStore((s) => s.setTacticsSeed);

  const { slug } = useParams();
  const navigate = useNavigate();

  const matchId = match?.id;
  // Poll while the match is in play so the live view and score keep moving.
  const { data: summary, isLoading: loading, error: queryError } = useMatchSummary(matchId, {
    refetchInterval: (query) => {
      const competition = query.state.data?.header?.competitions?.[0];
      if (competition?.status?.type?.state === 'in' || (!query.state.data && match?.status === 'live')) return LIVE_MATCH_MS;
      return startsSoon(competition) ? PREMATCH_POLL_MS : false;
    },
  });

  const normalized = useMemo(() => matchFromSummary(summary), [summary]);
  useDocumentHead(normalized);

  // Opened from a link (status unknown at first): show the live view once we learn it's live.
  const [pickedTab, setPickedTab] = useState(false);
  if (!pickedTab && normalized?.status) {
    setPickedTab(true);
    if (normalized.status === 'live') setActiveTab('live');
  }

  // Canonical slug redirect if slug is missing or wrong
  useEffect(() => {
    if (normalized?.home?.name && normalized?.away?.name && matchId) {
      const canonicalSlug = slugify(`${normalized.home.name} vs ${normalized.away.name}`);
      if (canonicalSlug && slug && slug !== canonicalSlug) {
        navigate(paths.match({ id: matchId, home: normalized.home, away: normalized.away }), { replace: true });
      }
    }
  }, [normalized, matchId, slug, navigate]);

  // One view of the match: the summary (fresh, polled) wins over the list's copy.
  const m = useMemo(() => {
    const list = match?.homeTeam?.name ? match : null;
    const n = normalized;
    const team = (side) => {
      const fromList = list?.[`${side}Team`] || {};
      const fromSummary = n?.[side] || {};
      const comp = summary?.header?.competitions?.[0]?.competitors?.find((c) => c.homeAway === side)?.team || {};
      return {
        id: String(fromSummary.id || fromList.id || list?.[`${side}TeamId`] || ''),
        name: fromSummary.name || fromList.name || (side === 'home' ? 'Home' : 'Away'),
        short: fromSummary.short || fromList.abbr || fromList.shortName || '',
        logo: fromList.logoUrl || fromList.logo || fromSummary.logo || '',
        color: comp.color || fromList.color || fromSummary.color,
        altColor: comp.alternateColor || fromList.altColor,
      };
    };
    return {
      id: n?.id || match?.id,
      league: n?.league?.name || list?.league || '',
      leagueSlug: n?.league?.espnSlug || list?.leagueSlug || '',
      status: n?.status || list?.status || 'upcoming',
      statusDetail: n ? (n.minute || '') : (list?.statusDetail || list?.time || ''),
      kickoff: n?.kickoff || list?.kickoff,
      score: n ? { home: n.home.score, away: n.away.score } : (list?.score || { home: 0, away: 0 }),
      home: team('home'),
      away: team('away'),
      details: summary?.keyEvents || list?.details || [],
    };
  }, [match, normalized, summary]);

  const kits = useMemo(() => featuredKits(m.home, m.away), [m.home, m.away]);
  const moments = useMemo(() => keyMoments(m.details, m.home.id, m.away.id), [m.details, m.home.id, m.away.id]);
  const scorers = useMemo(() => scorersBySide(moments), [moments]);
  const reds = useMemo(() => redCards(moments), [moments]);
  const recap = m.status === 'finished' ? (summary?.article?.headline || '') : '';

  // Counted once per match opened, when its names are known (for the site's stats).
  const countedOpen = useRef(null);
  const known = Boolean(normalized?.home?.name && normalized?.away?.name);
  useEffect(() => {
    if (!matchId || !known || countedOpen.current === matchId) return;
    countedOpen.current = matchId;
    trackOpen('match', matchId, `${m.home.name} v ${m.away.name}`);
  }, [matchId, known, m.home.name, m.away.name]);

  if (!matchId) return null;

  const isLive = m.status === 'live';

  const handleClose = () => {
    if (onClose) {
      onClose();
    } else if (window.history.state && window.history.state.idx > 0) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  const handleOpenTacticsBoard = () => {
    setTacticsSeed({
      league: m.leagueSlug || 'eng.1',
      eventId: m.id,
      home: { id: m.home.id, name: m.home.name, color: m.home.color, altColor: m.home.altColor, logo: m.home.logo },
      away: { id: m.away.id, name: m.away.name, color: m.away.color, altColor: m.away.altColor, logo: m.away.logo },
    });
    setActiveTabGlobal('tactics');
    handleClose();
  };

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'live', label: isLive ? 'Live' : 'Pitch', live: isLive },
    { id: 'analytics', label: 'Analytics' },
  ];

  // Arrow keys move between tabs (WAI-ARIA tabs pattern).
  const onTabKey = (e) => {
    const i = tabs.findIndex((t) => t.id === activeTab);
    let next = null;
    if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
    if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
    if (!next) return;
    e.preventDefault();
    setActiveTab(next.id);
    document.getElementById(`mc-tab-${next.id}`)?.focus();
  };

  const body = () => {
    if (loading) {
      return (
        <div className="mc-loading" aria-busy="true">
          <span className="sr-only">Loading…</span>
          <div className="mc-skel" /><div className="mc-skel" /><div className="mc-skel mc-skel-short" />
        </div>
      );
    }
    // Only when nothing has loaded: a failed refresh (while live) keeps what's on screen.
    if (queryError && !summary) {
      return <p className="mc-empty">Couldn&apos;t load this match. Check your connection and try again.</p>;
    }
    if (activeTab === 'live') return <LiveMatchView summary={summary} kickoff={m.kickoff} />;
    if (activeTab === 'analytics') {
      const analyticsMatch = {
        ...m,
        homeTeam: { ...m.home, logoUrl: m.home.logo },
        awayTeam: { ...m.away, logoUrl: m.away.logo },
        homeTeamId: m.home.id,
        awayTeamId: m.away.id,
      };
      return <div className="analytics-tab-wrapper"><AnalyticsTab match={analyticsMatch} rosters={summary?.rosters} onPlayerClick={onPlayerClick} /></div>;
    }
    return (
      <MatchOverview
        summary={summary}
        match={m}
        home={m.home}
        away={m.away}
        moments={moments}
        kits={kits}
        leagueSlug={m.leagueSlug}
        onPlayerClick={onPlayerClick}
        onTactics={handleOpenTacticsBoard}
      />
    );
  };

  return (
    <Modal
      isOpen={Boolean(matchId)}
      onClose={handleClose}
      className="stadium-modal mc"
      title={`${m.home.name} v ${m.away.name}`}
    >
      <h1 className="sr-only">
        {m.home.name} {m.status !== 'upcoming' && m.status !== 'postponed' ? `${m.score.home ?? 0}-${m.score.away ?? 0}` : 'vs'} {m.away.name}
      </h1>

      <MatchHeader
        match={m}
        home={m.home}
        away={m.away}
        kits={kits}
        scorers={scorers}
        reds={reds}
        recap={recap}
      />

      <div className="mc-share-row">
        <ShareButton
          path={paths.match(m)}
          title={`${m.home.name} v ${m.away.name}`}
          text={matchShareText(m)}
          label="Share match"
          what="match"
        />
      </div>

      <div className="mc-tabs" role="tablist" aria-label="Match sections">
        {tabs.map((t) => (
          <button
            key={t.id}
            id={`mc-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            aria-controls="mc-panel"
            tabIndex={activeTab === t.id ? 0 : -1}
            className={`mc-tab ${activeTab === t.id ? 'is-active' : ''}`}
            onClick={() => { setActiveTab(t.id); trackFeature(`tab:${t.id}`); }}
            onKeyDown={onTabKey}
          >
            {t.live && <span className="mc-live-dot" aria-hidden="true" />}
            {t.label}
          </button>
        ))}
      </div>

      <div id="mc-panel" role="tabpanel" aria-labelledby={`mc-tab-${activeTab}`} className="mc-panel">
        {body()}
      </div>
    </Modal>
  );
}
