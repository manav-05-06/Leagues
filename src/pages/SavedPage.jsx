import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import PageHead from '../components/layout/PageHead.jsx';
import MatchRow from '../components/matches/MatchRow.jsx';
import { savedSections } from '../ui/matchFormat.js';
import { paths } from '../routes.js';
import AlertsPanel from '../components/alerts/AlertsPanel.jsx';
import FollowedPlayers from '../components/player/FollowedPlayers.jsx';

function List({ matches }) {
  return (
    <div className="match-group-section">
      <ul className="match-group-list" role="list">
        {matches.map((m) => <MatchRow key={m.id} match={m} />)}
      </ul>
    </div>
  );
}

function Section({ title, matches }) {
  if (!matches.length) return null;
  return (
    <section className="page-section" aria-label={title}>
      <h2 className="page-section-h">
        {title}
        <span className="page-section-count tabular-nums">{matches.length}</span>
      </h2>
      <List matches={matches} />
    </section>
  );
}

/** Saved matches (Terrace style): live, coming up, results. */
export default function SavedPage({ matches = [], loading }) {
  useDocumentHead({ kind: 'static', page: 'saved' });
  const s = useMemo(() => savedSections(matches), [matches]);
  const count = matches.length;

  return (
    <div className="content-layout page-sections" style={{ paddingTop: 24, paddingBottom: 96 }}>
      <PageHead
        title="Saved"
        sub={count ? `${count} saved ${count === 1 ? 'match' : 'matches'}` : 'Matches you star and players you follow show up here.'}
      />

      <div className="saved-layout">
      <div className="saved-main">

      <FollowedPlayers />

      {loading && (
        <div className="page-section" aria-busy="true">
          <span className="sr-only">Loading saved matches…</span>
          {Array.from({ length: 4 }, (_, i) => <div key={i} className="page-skel" />)}
        </div>
      )}

      {!loading && count === 0 && (
        <div className="page-empty">
          <Star size={28} aria-hidden="true" />
          <p className="page-empty-title">No saved matches yet</p>
          <p>Tap the star on any match to keep it here.</p>
          <Link to={paths.home()} className="page-btn">Browse matches</Link>
        </div>
      )}

      {!loading && count > 0 && (
        <>
          <Section title="Live now" matches={s.live} />
          <Section title="Coming up" matches={s.upcoming} />
          <Section title="Results" matches={s.finished} />
        </>
      )}
      </div>
      <aside className="saved-aside">
        <AlertsPanel />
      </aside>
      </div>
    </div>
  );
}
