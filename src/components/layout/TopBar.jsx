import { Link, useLocation } from 'react-router-dom';
import LogoMark from '../icons/LogoMark.jsx';
import { Search } from 'lucide-react';
import { paths } from '../../routes.js';
import { useAppStore } from '../../store.js';
import InstallButton from '../InstallButton.jsx';
import SlidingMark from '../motion/SlidingMark.jsx';

export default function TopBar({ liveCount = 0 }) {
  const { pathname } = useLocation();
  const selectedLeague = useAppStore((s) => s.selectedLeague);

  const isMatchesActive =
    pathname === '/' ||
    pathname.startsWith('/match/') ||
    (pathname.startsWith('/league/') && !pathname.includes('/table'));
  const isLiveActive = pathname === '/live';
  const isTablesActive = pathname.includes('/table');
  const isTacticsActive = pathname === '/tactics';
  const isPredictionsActive = pathname === '/predictions';
  const isGuessActive = pathname.startsWith('/guess');
  const isReplayActive = pathname === '/replay';
  const isPlayersActive = pathname === '/players';
  const isSavedActive = pathname === '/saved';

  const tableTarget = paths.table(selectedLeague === 'all' ? 'eng.1' : selectedLeague);

  return (
    <header className="topbar">
      {/* Brand Section */}
      <Link to={paths.home()} className="topbar-brand" aria-label="Matchday Arena Home">
        <span className="topbar-brand-icon"><LogoMark size={24} /></span>
        <span className="topbar-brand-name">Matchday Arena</span>
      </Link>

      {/* Center Desktop Nav (≥ 768px) */}
      <nav className="topbar-nav" aria-label="Desktop Navigation">
        <Link
          to={paths.home()}
          className="topbar-nav-link"
          aria-current={isMatchesActive ? 'page' : undefined}
        >
          Matches
        </Link>
        <Link
          to={paths.live()}
          className="topbar-nav-link"
          aria-current={isLiveActive ? 'page' : undefined}
        >
          Live {liveCount > 0 ? `(${liveCount})` : ''}
        </Link>
        <Link
          to={tableTarget}
          className="topbar-nav-link"
          aria-current={isTablesActive ? 'page' : undefined}
        >
          Tables
        </Link>
        <Link
          to={paths.predictions()}
          className="topbar-nav-link"
          aria-current={isPredictionsActive ? 'page' : undefined}
        >
          Predictions
        </Link>
        <Link
          to={paths.guess()}
          className="topbar-nav-link topbar-nav-guess"
          aria-current={isGuessActive ? 'page' : undefined}
        >
          Guess
        </Link>
        <Link
          to={paths.tactics()}
          className="topbar-nav-link"
          aria-current={isTacticsActive ? 'page' : undefined}
        >
          Tactics
        </Link>
        <Link
          to={paths.replay()}
          className="topbar-nav-link"
          aria-current={isReplayActive ? 'page' : undefined}
        >
          Replay
        </Link>
        <Link
          to={paths.players()}
          className="topbar-nav-link"
          aria-current={isPlayersActive ? 'page' : undefined}
        >
          Players
        </Link>
        <Link
          to={paths.saved()}
          className="topbar-nav-link"
          aria-current={isSavedActive ? 'page' : undefined}
        >
          Saved
        </Link>
        <SlidingMark />
      </nav>

      {/* Right Actions: Live Pill & Search */}
      <div className="topbar-actions">
        <InstallButton />
        <Link
          to={paths.live()}
          className={`topbar-live-pill ${liveCount === 0 ? 'is-zero' : ''}`}
          aria-label={liveCount > 0 ? `${liveCount} matches live now` : 'Live matches'}
          aria-current={isLiveActive ? 'page' : undefined}
        >
          <span className="live-pulse-dot" aria-hidden="true" />
          <span className="tabular-nums">
            {liveCount > 0 ? `${liveCount} Live` : 'Live'}
          </span>
        </Link>

        <Link
          to={paths.players()}
          className="topbar-search-link"
          aria-label="Search players"
          aria-current={isPlayersActive ? 'page' : undefined}
        >
          <Search size={18} />
        </Link>
      </div>
    </header>
  );
}
