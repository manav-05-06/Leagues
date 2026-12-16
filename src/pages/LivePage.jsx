import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../routes.js';
import { useAppStore } from '../store.js';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import { useLiveWindowMatches } from '../hooks/useMatches.js';
import MatchGroup from '../components/matches/MatchGroup.jsx';
import MatchRow from '../components/matches/MatchRow.jsx';
import MatchesShell from '../components/layout/MatchesShell.jsx';
import PageHead from '../components/layout/PageHead.jsx';
import ScoresDelayedNote from '../components/matches/ScoresDelayedNote.jsx';
import { groupByLeague, liveSections } from '../ui/matchFormat.js';

// Re-check the sections once a minute (kick-offs move from "soon" to live).
function useMinuteClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60 * 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function formatTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function Section({ title, count, children }) {
  return (
    <section className="page-section" aria-label={title}>
      <h2 className="page-section-h">
        {title}
        <span className="page-section-count tabular-nums">{count}</span>
      </h2>
      {children}
    </section>
  );
}

function FlatList({ matches }) {
  return (
    <div className="match-group-section">
      <ul className="match-group-list" role="list">
        {matches.map((m) => (
          <MatchRow key={m.id} match={m} />
        ))}
      </ul>
    </div>
  );
}

export default function LivePage() {
  useDocumentHead({ kind: 'static', page: 'live' });
  const now = useMinuteClock();
  const season = useAppStore((s) => s.selectedSeason);
  const { data: todayData, isLoading, delayed, updatedAt } = useLiveWindowMatches();

  const sections = useMemo(() => liveSections(todayData?.matches || [], now), [todayData, now]);
  const liveGroups = useMemo(() => groupByLeague(sections.live), [sections.live]);

  return (
    <MatchesShell season={season} rail={null}>
    <div className="content-layout page-sections" style={{ paddingTop: 24, paddingBottom: 96 }}>
      <PageHead
        title="Live"
        live={sections.live.length > 0}
        sub={isLoading ? 'Checking today\u2019s matches…' : sections.live.length
          ? `${sections.live.length} ${sections.live.length === 1 ? 'match' : 'matches'} in play · updates by itself`
          : 'Nothing in play right now'}
      />

      {!isLoading && delayed && <ScoresDelayedNote updatedAt={updatedAt} />}

      {isLoading ? (
        <div className="page-section" aria-busy="true">
          <span className="sr-only">Loading matches…</span>
          {Array.from({ length: 4 }, (_, i) => <div key={i} className="page-skel" />)}
        </div>
      ) : (
        <>
          {sections.live.length > 0 ? (
            <Section title="Live now" count={sections.live.length}>
              <div className="match-groups-wrapper">
                {liveGroups.map((group) => (
                  <MatchGroup key={group.id} group={group} />
                ))}
              </div>
            </Section>
          ) : (
            <div className="page-empty" role="status">
              <p className="page-empty-title">No matches are live right now</p>
              {sections.next && (
                <p>
                  Next: {sections.next.homeTeam?.name} v {sections.next.awayTeam?.name} at{' '}
                  {formatTime(sections.next.kickoff)}
                </p>
              )}
              <Link to={paths.home()} className="page-btn">See today&apos;s matches</Link>
            </div>
          )}

          {sections.soon.length > 0 && (
            <Section title="Starting in the next 2 hours" count={sections.soon.length}>
              <FlatList matches={sections.soon} />
            </Section>
          )}

          {sections.later.length > 0 && (
            <Section title="Later today" count={sections.later.length}>
              <FlatList matches={sections.later} />
            </Section>
          )}

          {sections.finished.length > 0 && (
            <Section title="Recently finished" count={sections.finished.length}>
              <FlatList matches={sections.finished} />
            </Section>
          )}
        </>
      )}
    </div>
    </MatchesShell>
  );
}
