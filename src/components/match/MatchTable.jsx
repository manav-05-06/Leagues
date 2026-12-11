import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveStandings } from '../../hooks/useLiveStandings.js';
import { matchTableRows } from '../../ui/matchInfo.js';
import { kickoffText } from '../../ui/teamPage.js';
import { currentSeason } from '../../ui/seasons.js';
import { paths } from '../../routes.js';

/** "Kick-off Sat 13 Dec · 15:00, in 2 days", refreshed every half minute. */
export function Countdown({ kickoff }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30 * 1000);
    return () => clearInterval(t);
  }, []);
  const { when, countdown } = kickoffText(kickoff, now);
  if (!when) return null;
  return (
    <section className="mc-section mc-countdown" aria-label="Kick-off">
      <span className="mc-countdown-when">{when}</span>
      {countdown && <span className="mc-countdown-in">Kick-off {countdown}</span>}
    </section>
  );
}

/** Both teams' places in the league table, before a match. */
export function MatchTable({ summary, leagueSlug, home, away }) {
  const season = summary?.header?.season?.year != null ? String(summary.header.season.year) : currentSeason(leagueSlug);
  const { data } = useLiveStandings(leagueSlug, season, { enabled: Boolean(leagueSlug && leagueSlug !== 'all') });
  const table = useMemo(() => matchTableRows(data?.groups, home.id, away.id), [data, home.id, away.id]);
  if (!table) return null;
  return (
    <section className="mc-section" aria-labelledby="mc-table">
      <div className="mc-h-row">
        <h3 id="mc-table" className="mc-h">League table</h3>
        {table.pointsGap != null && (
          <span className="mc-legend">{table.pointsGap === 0 ? 'Level on points' : `${table.pointsGap} pt${table.pointsGap === 1 ? '' : 's'} apart`}</span>
        )}
      </div>
      <table className="mc-table">
        <caption className="sr-only">League places of {home.name} and {away.name}</caption>
        <thead><tr><th scope="col">#</th><th scope="col">Team</th><th scope="col">P</th><th scope="col">GD</th><th scope="col">Pts</th></tr></thead>
        <tbody>
          {table.rows.map((r) => (
            <tr key={r.team?.id || r.rank} className={[r.side ? `is-${r.side}` : '', r.gapBefore ? 'is-gap' : ''].join(' ').trim() || undefined}>
              <td>{r.rank}</td>
              <th scope="row">
                <Link to={paths.team({ id: r.team?.id, name: r.team?.name })} className="mc-table-team">
                  {r.team?.logo && <img src={r.team.logo} alt="" width="18" height="18" loading="lazy" />}
                  {r.team?.shortName || r.team?.name}
                </Link>
              </th>
              <td>{r.stats?.played}</td>
              <td>{r.stats?.goalDiff}</td>
              <td className="mc-table-pts">{r.stats?.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Link to={paths.table(leagueSlug)} className="mc-table-all">Full table</Link>
    </section>
  );
}
