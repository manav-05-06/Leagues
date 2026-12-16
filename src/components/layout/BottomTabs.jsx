import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CalendarDays, Radio, Table2, ClipboardList, MoreHorizontal } from 'lucide-react';
import { paths } from '../../routes.js';
import { useAppStore } from '../../store.js';
import MoreSheet from './MoreSheet.jsx';
import SlidingMark from '../motion/SlidingMark.jsx';

export default function BottomTabs({ liveCount = 0 }) {
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const { pathname } = useLocation();
  const selectedLeague = useAppStore((s) => s.selectedLeague);

  const isMatchesActive =
    pathname === '/' ||
    pathname.startsWith('/match/') ||
    (pathname.startsWith('/league/') && !pathname.includes('/table'));
  const isLiveActive = pathname === '/live';
  const isTablesActive = pathname.includes('/table');
  const isTacticsActive = pathname === '/tactics';
  const isMoreActive =
    pathname === '/predictions' ||
    pathname.startsWith('/guess') ||
    pathname === '/replay' ||
    pathname === '/players' ||
    pathname === '/saved' ||
    pathname === '/about' ||
    pathname === '/feedback';

  const tableTarget = paths.table(selectedLeague === 'all' ? 'eng.1' : selectedLeague);

  return (
    <>
      <nav aria-label="Main" className="bottom-tabs">
        <Link
          to={paths.home()}
          className="bottom-tab-item"
          aria-current={isMatchesActive ? 'page' : undefined}
        >
          <CalendarDays size={20} />
          <span>Matches</span>
        </Link>

        <Link
          to={paths.live()}
          className="bottom-tab-item"
          aria-current={isLiveActive ? 'page' : undefined}
        >
          <Radio size={20} />
          <span>Live</span>
          {liveCount > 0 && (
            <span className="bottom-tab-badge tabular-nums">{liveCount}</span>
          )}
        </Link>

        <Link
          to={tableTarget}
          className="bottom-tab-item"
          aria-current={isTablesActive ? 'page' : undefined}
        >
          <Table2 size={20} />
          <span>Tables</span>
        </Link>

        <Link
          to={paths.tactics()}
          className="bottom-tab-item"
          aria-current={isTacticsActive ? 'page' : undefined}
        >
          <ClipboardList size={20} />
          <span>Tactics</span>
        </Link>

        <button
          type="button"
          className={`bottom-tab-item ${isMoreActive || isMoreOpen ? 'active' : ''}`}
          onClick={() => setIsMoreOpen(true)}
          aria-label="More navigation options"
          aria-haspopup="dialog"
          aria-expanded={isMoreOpen}
        >
          <MoreHorizontal size={20} />
          <span>More</span>
        </button>
        <SlidingMark />
      </nav>

      <MoreSheet isOpen={isMoreOpen} onClose={() => setIsMoreOpen(false)} />
    </>
  );
}
