import { useEffect, useMemo, useState } from 'react';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import { useTodayMatches } from '../hooks/useMatches.js';
import MatchGroup from '../components/matches/MatchGroup.jsx';
import MatchRow from '../components/matches/MatchRow.jsx';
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
    <section className="live-section" aria-label={title}>
      <h2 className="live-section-title">
        {title}
        <span className="live-section-count tabular-nums">{count}</span>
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
  const { data: todayData, isLoading } = useTodayMatches();

  const sections = useMemo(() => liveSections(todayData?.matches || [], now), [todayData, now]);
  const liveGroups = useMemo(() => groupByLeague(sections.live), [sections.live]);

  return (
    <div className="content-layout live-page">
      <h1 className="live-page-title">Live football scores</h1>

      {isLoading ? (
        <p className="empty-state-text" role="status">Loading matches…</p>
      ) : (
        <>
          <Section title="Live now" count={sections.live.length}>
            {sections.live.length > 0 ? (
              <div className="match-groups-wrapper">
                {liveGroups.map((group) => (
                  <MatchGroup key={group.id} group={group} />
                ))}
              </div>
            ) : (
              <div className="empty-state" role="status">
                <p className="empty-state-title">No matches are live right now.</p>
                {sections.next && (
                  <p className="empty-state-text">
                    Next: {sections.next.homeTeam?.name} vs {sections.next.awayTeam?.name} at{' '}
                    {formatTime(sections.next.kickoff)}
                  </p>
                )}
              </div>
            )}
          </Section>

          {sections.soon.length > 0 && (
            <Section title="Starting in the next 2 hours" count={sections.soon.length}>
              <FlatList matches={sections.soon} />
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
  );
}
