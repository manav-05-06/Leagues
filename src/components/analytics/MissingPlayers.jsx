import { useMemo } from 'react';
import { useTeamSquad } from '../../hooks/useTactics';
import { lineups as buildLineups } from '../../ui/matchInfo.js';
import { missingKeyPlayers } from '../../ui/missingPlayers.js';

const STATUS = { out: 'Not in the squad', bench: 'On the bench', unknown: 'Not starting' };

/**
 * Key players who aren't starting, under the prediction. Shows nothing until
 * ESPN has the line-ups (about an hour before kick-off).
 */
export default function MissingPlayers({ rosters, leagueSlug, home, away }) {
  const lineups = useMemo(() => buildLineups(rosters), [rosters]);
  const homeSquad = useTeamSquad(leagueSlug, home?.id, { enabled: Boolean(lineups.home && leagueSlug && home?.id) });
  const awaySquad = useTeamSquad(leagueSlug, away?.id, { enabled: Boolean(lineups.away && leagueSlug && away?.id) });

  const sides = useMemo(() => [
    { key: 'home', team: home, missing: missingKeyPlayers(lineups.home, homeSquad.data) },
    { key: 'away', team: away, missing: missingKeyPlayers(lineups.away, awaySquad.data) },
  ], [lineups, home, away, homeSquad.data, awaySquad.data]);

  const withMissing = sides.filter((s) => s.missing?.length);
  if (!withMissing.length) {
    // Only say "none" when both sides could be checked.
    if (sides.some((s) => !s.missing)) return null;
    return <p className="missing-players-none">Line-ups are out: both teams start all their key players.</p>;
  }

  return (
    <section className="missing-players" aria-label="Key players not starting">
      <h4>Key players not starting</h4>
      {withMissing.map(({ key, team, missing }) => (
        <div key={key} className="missing-players-team">
          <p>{team?.name}</p>
          <ul>
            {missing.map((p) => (
              <li key={p.id}>
                <span><strong>{p.name}</strong>{p.text && ` · ${p.text}`}</span>
                <span className={`missing-players-status is-${p.status}`}>{STATUS[p.status]}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="prediction-why-note">
        From the announced line-ups and this season’s numbers in this competition. The win chances above don’t take this into account.
      </p>
    </section>
  );
}
