import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchWeekPredictions } from '../../analyticsApi';
import { useLiveStandings } from '../../hooks/useLiveStandings.js';
import { getLeagueSeo } from '../../seo/leagues.js';
import { paths } from '../../routes.js';
import { darkCrest } from '../../ui/crest.js';
import { kickoffText } from '../../ui/teamPage.js';
import { nextPredictions, percents, pickLabel } from '../../ui/weekPredictions.js';
import { useNow } from '../../hooks/useBeatModel.js';

const PICKS = 5;
const TABLE_ROWS = 10;

/** The right side of the matches pages on big screens: the model's next picks and a league table. */
export default function MatchesAside({ league, season }) {
  return (
    <aside className="side" aria-label="Predictions and table">
      <ModelPicks league={league} />
      <MiniTable slug={league === 'all' ? 'eng.1' : league} season={season} />
    </aside>
  );
}

function ModelPicks({ league }) {
  const now = useNow();
  // The predictions page's own cache entry.
  const { data } = useQuery({
    queryKey: ['predictions', 'week'],
    queryFn: () => fetchWeekPredictions(7),
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });
  const next = nextPredictions(data?.matches, { league, now, limit: PICKS });
  if (!next.length) return null;

  return (
    <section className="side-box" aria-labelledby="side-picks">
      <header className="side-head">
        <h2 id="side-picks">Model’s picks</h2>
        <Link to={paths.predictions()}>All predictions</Link>
      </header>
      <ul className="side-picks">
        {next.map((m) => {
          const p = percents(m.win_probability);
          return (
            <li key={m.event_id}>
              <Link to={paths.match({ id: m.event_id, home: m.home.name, away: m.away.name })}>
                <span className="side-when">{kickoffText(m.kickoff).when}</span>
                <span className="side-teams">{m.home.name} v {m.away.name}</span>
                <span className="side-bar" aria-hidden="true">
                  {['home', 'draw', 'away'].map((k) => (
                    <span key={k} className={m.pick === k ? 'is-pick' : undefined} style={{ width: `${p[k]}%` }} />
                  ))}
                </span>
                <span className="side-pick">{pickLabel(m)} <b>{p[m.pick]}%</b></span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Link to={paths.predictions()} className="side-cta">Beat the model</Link>
    </section>
  );
}

function MiniTable({ slug, season }) {
  const { data } = useLiveStandings(slug, season);
  // One table only: a cup with many groups belongs on its own page.
  const rows = data?.groups?.length === 1 ? data.groups[0].entries || [] : [];
  if (!rows.length) return null;

  return (
    <section className="side-box" aria-labelledby="side-table">
      <header className="side-head">
        <h2 id="side-table">{getLeagueSeo(slug)?.name || data.leagueName}</h2>
        <Link to={paths.table(slug)}>Full table</Link>
      </header>
      <table className="side-table">
        <thead>
          <tr><th scope="col">#</th><th scope="col">Team</th><th scope="col">P</th><th scope="col">GD</th><th scope="col">Pts</th></tr>
        </thead>
        <tbody>
          {rows.slice(0, TABLE_ROWS).map((r) => (
            <tr key={r.team?.id || r.rank}>
              <td>{r.rank}</td>
              <th scope="row">
                <Link to={paths.team({ id: r.team?.id, name: r.team?.name })}>
                  {r.team?.logo && <img src={darkCrest(r.team.logo, 40)} alt="" width="18" height="18" loading="lazy" />}
                  <span>{r.team?.shortName || r.team?.name}</span>
                </Link>
              </th>
              <td>{r.stats?.played}</td>
              <td>{r.stats?.goalDiff}</td>
              <td>{r.stats?.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
