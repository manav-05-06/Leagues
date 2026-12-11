import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLeagueLeaders, useLeagueExtraLeaders, useStandings, useLeagueSeason } from '../hooks/useMatches';
import { CORE_CATEGORIES, perGame, teamLeaders } from '../ui/leagueStats.js';
import { seasonLabel } from '../ui/leagueTable.js';
import { paths } from '../routes.js';
import { usePlayerPhotos } from '../hooks/usePlayerPhotos.js';
import PlayerPhoto from './PlayerPhoto.jsx';

/**
 * League stats.
 * Players: top scorers, assists and goal contributions (top 10, up to 20 on
 * request), then shots on target, saves and cards (top 5). Tapping a player
 * opens their player card.
 * Teams: most goals, best defence, clean sheets and form over the last five,
 * from the table and the season's results. Tapping a team opens its page.
 */
export default function LeagueStats({ slug, season, name, onPlayerSelect }) {
  const players = useLeagueLeaders(slug, season);
  const extra = useLeagueExtraLeaders(slug, season);
  // Both shared with the Table view and the league's matches page (same cache).
  const standings = useStandings(slug, season);
  const seasonMatches = useLeagueSeason(slug, season);

  const entries = useMemo(() => (standings.data?.groups || []).flatMap((g) => g.entries || []), [standings.data]);
  const teams = useMemo(
    () => (entries.length ? teamLeaders(entries, seasonMatches.data?.matches) : null),
    [entries, seasonMatches.data],
  );

  const open = onPlayerSelect
    ? (row) => onPlayerSelect({ id: row.id, teamId: row.team?.id, leagueSlug: slug })
    : null;
  const teamHref = (row) => paths.team({ id: row.id, name: row.name });

  const data = players.data;
  // Photos for every player on the boards, in a few batched lookups.
  const photoPlayers = useMemo(() => {
    const rows = [...Object.values(data || {}), ...Object.values(extra.data || {})]
      .filter(Array.isArray)
      .flatMap((list) => list.slice(0, 20));
    return rows.map((r) => ({ name: r.name, photo: r.photo || '' }));
  }, [data, extra.data]);
  const { photoFor } = usePlayerPhotos(photoPlayers);
  const hasPlayers = Boolean(data?.goals?.length || data?.assists?.length);
  const hasTeams = Boolean(teams && (teams.attack.length || teams.form.length));
  const extraCats = CORE_CATEGORIES.filter((c) => extra.data?.[c.key]?.length);

  if (players.isLoading && standings.isLoading) {
    return (
      <div className="ls-grid" aria-busy="true">
        <span className="sr-only">Loading stats…</span>
        {[0, 1, 2].map((i) => <SkeletonCard key={i} rows={6} />)}
      </div>
    );
  }

  if (players.error && !hasTeams) {
    return (
      <div className="lt-empty">
        <p>Couldn&apos;t load stats. Check your connection and try again.</p>
        <button type="button" className="lt-btn" onClick={() => players.refetch()} disabled={players.isFetching}>
          {players.isFetching ? 'Trying…' : 'Try again'}
        </button>
      </div>
    );
  }

  if (!players.isLoading && !hasPlayers && !standings.isLoading && !hasTeams) {
    return (
      <div className="lt-empty">
        <p>No stats for {name} in {seasonLabel(season, slug)} yet.</p>
      </div>
    );
  }

  return (
    <div className="ls">
      {(players.isLoading || hasPlayers) && (
        <section className="ls-group" aria-labelledby="ls-players">
          <h2 id="ls-players" className="ls-group-h">Players</h2>
          {players.isLoading ? (
            <div className="ls-grid" aria-busy="true">
              {[0, 1, 2].map((i) => <SkeletonCard key={i} rows={6} />)}
            </div>
          ) : (
            <div className="ls-grid">
              <Board
                title="Top scorers"
                unit="goals"
                rows={data.goals}
                onOpen={open}
                photoFor={photoFor}
                sub={(r) => playerSub(r, [apps(r.apps), perGameText(r)])}
              />
              <Board
                title="Assists"
                unit="assists"
                rows={data.assists}
                onOpen={open}
                photoFor={photoFor}
                sub={(r) => playerSub(r, [apps(r.apps)])}
              />
              <Board
                title="Goals + assists"
                unit="G+A"
                rows={data.contributions}
                onOpen={open}
                photoFor={photoFor}
                sub={(r) => playerSub(r, [`${r.goals} G · ${r.assists} A`])}
              />
            </div>
          )}

          {extra.isLoading && (
            <div className="ls-grid is-small" aria-busy="true">
              <span className="sr-only">Loading more stats…</span>
              {CORE_CATEGORIES.map((c) => <SkeletonCard key={c.key} rows={4} />)}
            </div>
          )}
          {extraCats.length > 0 && (
            <div className="ls-grid is-small">
              {extraCats.map((c) => (
                <Board
                  key={c.key}
                  title={c.label}
                  unit={c.unit}
                  rows={extra.data[c.key]}
                  onOpen={open}
                  photoFor={photoFor}
                  sub={(r) => playerSub(r, [])}
                  limit={5}
                  small
                />
              ))}
            </div>
          )}
        </section>
      )}

      {(standings.isLoading || hasTeams) && (
        <section className="ls-group" aria-labelledby="ls-teams">
          <h2 id="ls-teams" className="ls-group-h">Teams</h2>
          {standings.isLoading ? (
            <div className="ls-grid is-small" aria-busy="true">
              {[0, 1, 2, 3].map((i) => <SkeletonCard key={i} rows={4} />)}
            </div>
          ) : (
            <div className="ls-grid is-small">
              <Board title="Most goals" unit="goals" rows={teams.attack} hrefFor={teamHref} sub={(r) => r.detail} limit={5} small />
              <Board title="Best defence" unit="conceded" rows={teams.defence} hrefFor={teamHref} sub={(r) => r.detail} limit={5} small />
              {seasonMatches.isLoading ? (
                <SkeletonCard rows={4} title="Clean sheets" />
              ) : teams.cleanSheets.length > 0 ? (
                <Board title="Clean sheets" unit="clean sheets" rows={teams.cleanSheets} hrefFor={teamHref} sub={(r) => r.detail} limit={5} small />
              ) : null}
              {teams.form.length > 0 && (
                <Board
                  title="Form, last 5"
                  unit="points"
                  rows={teams.form}
                  hrefFor={teamHref}
                  sub={(r) => <FormChips results={r.results} />}
                  limit={5}
                  small
                />
              )}
            </div>
          )}
        </section>
      )}

      <p className="ls-note">
        Stats from ESPN for {name}, {seasonLabel(season, slug)}. Teams or players level on the same number share a place.
      </p>
    </div>
  );
}

const apps = (n) => (n ? `${n} ${n === 1 ? 'app' : 'apps'}` : '');
const perGameText = (r) => {
  const pg = perGame(r.value, r.apps);
  return pg ? `${pg} a game` : '';
};

function playerSub(r, parts) {
  const extra = parts.filter(Boolean).join(' · ');
  return (
    <>
      {r.team?.name}
      {extra ? <span className="ls-detail"> · {extra}</span> : null}
    </>
  );
}

const RESULT_LABEL = { W: 'Won', D: 'Drew', L: 'Lost' };

function FormChips({ results }) {
  return (
    <span className="ls-form" aria-label={`Oldest to newest: ${results.map((r) => RESULT_LABEL[r]).join(', ')}`}>
      {results.map((r, i) => (
        <span key={i} className={`ls-chip is-${r}`} aria-hidden="true">{r}</span>
      ))}
    </span>
  );
}

function SkeletonCard({ rows, title }) {
  return (
    <div className="lt-card ls-card" aria-busy="true">
      {title && <h3 className="ls-h">{title}</h3>}
      {Array.from({ length: rows }, (_, j) => <div key={j} className="lt-skel" />)}
    </div>
  );
}

/**
 * One ranked list. Rows open a player card (onOpen) or link to a page (hrefFor).
 * Row: { id, name, value, rank, tied, logo? , team? }
 */
function Board({ title, unit, rows, onOpen, hrefFor, sub, limit = 10, small = false, photoFor }) {
  const [expanded, setExpanded] = useState(false);
  const max = small ? limit : expanded ? 20 : limit;
  const shown = rows.slice(0, max);
  const id = `ls-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

  return (
    <section className={`lt-card ls-card ${small ? 'is-small' : ''}`} aria-labelledby={id}>
      <h3 id={id} className="ls-h">{title}</h3>
      {shown.length === 0 ? (
        <p className="ls-empty">No one yet.</p>
      ) : (
        <ol className="ls-list">
          {shown.map((r, i) => {
            const logo = r.logo ?? r.team?.logo;
            const body = (
              <>
                <span className="ls-rank" aria-label={r.tied ? `Joint ${r.rank}` : `Rank ${r.rank}`}>
                  {r.tied && i > 0 && shown[i - 1].rank === r.rank ? '' : r.rank}
                </span>
                {photoFor ? (
                  <span className="ls-face">
                    <PlayerPhoto name={r.name} src={photoFor(r)} size={32} lookup={false} />
                    {logo && <img className="ls-face-crest" src={logo} alt="" width="16" height="16" loading="lazy" />}
                  </span>
                ) : logo
                  ? <img className="ls-crest" src={logo} alt="" width="24" height="24" loading="lazy" />
                  : <span className="ls-crest is-blank" aria-hidden="true" />}
                <span className="ls-who">
                  <span className="ls-name">{r.name}</span>
                  {sub && <span className="ls-sub">{sub(r)}</span>}
                </span>
                <span className="ls-value">
                  {r.value}
                  <span className="sr-only"> {unit}</span>
                </span>
              </>
            );
            let row;
            if (hrefFor) row = <Link to={hrefFor(r)} className="ls-row">{body}</Link>;
            else if (onOpen) row = <button type="button" className="ls-row" onClick={() => onOpen(r)}>{body}</button>;
            else row = <div className="ls-row">{body}</div>;
            return (
              <li key={r.id} className={i === 0 && !r.tied ? 'is-first' : undefined}>{row}</li>
            );
          })}
        </ol>
      )}
      {!small && rows.length > limit && (
        <button type="button" className="ls-more" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
          {expanded ? 'Show top 10' : `Show top ${Math.min(20, rows.length)}`}
        </button>
      )}
    </section>
  );
}
