import { useMemo, useState } from 'react';
import { ClipboardList, Download, PlayCircle } from 'lucide-react';
import { matchStats, homeShare, topPerformer, sentenceCase, leaderValue } from '../../ui/matchCentre.js';
import { playerRatings, substitutions, minuteNumber, ratingBand } from '../../ui/playerRatings.js';
import { BallIcon, CardIcon } from './MatchIcons';
import PlayerRatings, { Substitutions } from './PlayerRatings';
import { FormGuide, MatchFacts, Lineups, HeadToHead } from './MatchExtras';
import { recentForm, matchFacts, headToHead, lineups as buildLineups } from '../../ui/matchInfo.js';
import { commentaryPlays, ratingEvents, momentum } from '../../ui/commentary.js';
import Momentum from './Momentum';
import PlayerPhoto from '../PlayerPhoto';
import { MatchTable, Countdown } from './MatchTable';
import { usePlayerPhotos } from '../../hooks/usePlayerPhotos.js';

/**
 * Overview tab: key moments, stats, top performer, last meetings, season
 * leaders, then actions. Each section hides itself when ESPN has no data.
 */
export default function MatchOverview({ summary, match, home, away, moments, kits, leagueSlug, onPlayerClick, onTactics }) {
  const stats = useMemo(() => matchStats(summary?.boxscore), [summary]);
  const [allStats, setAllStats] = useState(false);
  const isFinished = match.status === 'finished';
  const isUpcoming = match.status === 'upcoming';

  const isLive = match.status === 'live';

  // Ratings need the match to have started; live ratings run to the current minute.
  // Live minute from the status ("67'", "45'+2'", "HT"); 90 if ESPN gives none.
  const nowMinute = !isLive ? null
    : /^(HT|half)/i.test(String(match.statusDetail || '')) ? 45
      : Math.min(120, minuteNumber(match.statusDetail) ?? 90);
  const ratings = useMemo(() => {
    if (!isFinished && !isLive) return { home: [], away: [], best: null };
    return playerRatings(summary?.rosters, { endMinute: isFinished ? 90 : nowMinute, score: match.score });
  }, [isFinished, isLive, summary, nowMinute, match.score]);
  const plays = useMemo(() => commentaryPlays(summary?.commentary), [summary]);
  const events = useMemo(() => ratingEvents(plays, ratings), [plays, ratings]);
  const pressure = useMemo(() => momentum(plays, home.name, away.name), [plays, home.name, away.name]);
  const hasMomentum = pressure.some((b) => b.home || b.away);
  const subs = useMemo(
    () => substitutions(summary?.rosters, summary?.keyEvents, home.id, away.id),
    [summary, home.id, away.id],
  );
  const hasRatings = ratings.home.length > 0 || ratings.away.length > 0;
  const form = useMemo(() => recentForm(summary?.lastFiveGames), [summary]);
  const facts = useMemo(() => matchFacts(summary), [summary]);
  const lineups = useMemo(() => buildLineups(summary?.rosters), [summary]);
  const hasLineups = Boolean(lineups.home || lineups.away);
  const hasForm = Boolean(form[home.id]?.length || form[away.id]?.length);

  const top = useMemo(() => {
    if (!isFinished) return null;
    const fallback = topPerformer({ moments, leaders: summary?.leaders, home, away, score: match.score });
    const b = ratings.best;
    if (!b) return fallback;
    const team = ratings.home.includes(b) ? home : away;
    const st = b.stats;
    const bits = [];
    if (st.goals) bits.push(`${st.goals} goal${st.goals > 1 ? 's' : ''}`);
    if (st.assists) bits.push(`${st.assists} assist${st.assists > 1 ? 's' : ''}`);
    if (st.saves) bits.push(`${st.saves} save${st.saves > 1 ? 's' : ''}`);
    if (!bits.length && st.onTarget) bits.push(`${st.onTarget} on target`);
    return {
      id: b.id,
      teamId: team.id,
      name: b.name,
      team: team.name,
      reason: bits.join(', ') || 'Highest rated',
      image: fallback?.id === b.id ? fallback.image : '',
      rating: b.rating.toFixed(1),
      estimated: true,
    };
  }, [isFinished, moments, summary, home, away, match.score, ratings]);
  const h2h = useMemo(() => headToHead(summary?.seasonseries, home.id, away.id), [summary, home.id, away.id]);
  // Memoised so `faces` below keeps the same list (and the photo lookup isn't
  // repeated) while the summary is unchanged.
  const leaders = useMemo(() => summary?.leaders || [], [summary?.leaders]);

  // Photos for everyone the page names, looked up in one batch (full names:
  // the ratings show short ones like "A. Kinsky").
  const faces = useMemo(() => {
    const list = [...ratings.home, ...ratings.away].map((p) => ({ name: p.name }));
    if (top?.name) list.push({ name: top.name });
    leaders.forEach((t) => (t.leaders || []).forEach((c) => {
      const a = c.leaders?.[0]?.athlete;
      if (a?.displayName) list.push({ name: a.displayName });
    }));
    return list;
  }, [ratings, top, leaders]);
  const { photoFor } = usePlayerPhotos(faces);

  const player = (p, teamId) => {
    if (!p?.name) return <span>Unknown</span>;
    if (!p.id || !onPlayerClick) return <span>{p.name}</span>;
    return (
      <button type="button" className="mc-link" onClick={() => onPlayerClick(p.id, teamId, leagueSlug)}>
        {p.name}
      </button>
    );
  };

  const hasAnything = moments.length || stats.key.length || top || h2h || leaders.length || hasRatings || subs.length || hasLineups || hasForm;

  return (
    <div className="mc-overview" style={{ '--home': kits.home, '--away': kits.away }}>
      {/* Two columns on laptops; on phones both wrappers dissolve and `order` keeps the single-column sequence. */}
      <div className="mc-ov-main">
        {isUpcoming && <Countdown kickoff={match.kickoff} />}
        {moments.length > 0 && (
          <section className="mc-section" aria-labelledby="mc-moments">
            <h3 id="mc-moments" className="mc-h">Key moments</h3>
            <ol className="mc-moments">
              {moments.map((m) => {
                const teamId = m.side === 'home' ? home.id : away.id;
                const content = (
                  <span className="mc-moment-body">
                    <span className="mc-moment-player">
                      {player(m.player, teamId)}
                      {m.kind === 'pen' && <span className="mc-tag">pen</span>}
                      {m.kind === 'og' && <span className="mc-tag">og</span>}
                    </span>
                    {m.assist?.name && <span className="mc-moment-assist">Assist: {m.assist.name}</span>}
                  </span>
                );
                const icon = m.kind === 'yellow' || m.kind === 'red'
                  ? <CardIcon colour={m.kind} />
                  : <BallIcon className="mc-moment-ball" />;
                const label = { goal: 'Goal', pen: 'Penalty goal', og: 'Own goal', yellow: 'Yellow card', red: 'Red card' }[m.kind];
                return (
                  <li key={m.key} className={`mc-moment is-${m.side || 'none'} kind-${m.kind}`}>
                    <span className="mc-moment-side">{m.side === 'home' && content}</span>
                    <span className="mc-moment-mid">
                      <span className="mc-moment-min">{m.minute}</span>
                      <span className="mc-moment-icon" role="img" aria-label={label}>{icon}</span>
                    </span>
                    <span className="mc-moment-side">{m.side === 'away' && content}</span>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {subs.length > 0 && <Substitutions subs={subs} home={home} away={away} renderPlayer={player} />}

        {hasMomentum && <Momentum blocks={pressure} home={home} away={away} kits={kits} nowMinute={nowMinute} />}

        {stats.key.length > 0 && (
          <section className="mc-section" aria-labelledby="mc-stats">
            <div className="mc-h-row">
              <h3 id="mc-stats" className="mc-h">Stats</h3>
              <span className="mc-legend">
                <i style={{ background: kits.home }} /> {home.short || home.name}
                <i style={{ background: kits.away }} /> {away.short || away.name}
              </span>
            </div>
            <div className="mc-stats">
              {(allStats ? [...stats.key, ...stats.more] : stats.key).map((s) => {
                const share = homeShare(s);
                const lead = s.home === s.away ? null : s.home > s.away ? 'home' : 'away';
                return (
                  <div key={s.name} className="mc-stat">
                    <span className={`mc-stat-v ${lead === 'home' ? 'is-lead' : ''}`}>{s.homeText}</span>
                    <span className="mc-stat-l">{s.label}</span>
                    <span className={`mc-stat-v is-away ${lead === 'away' ? 'is-lead' : ''}`}>{s.awayText}</span>
                    <span className="mc-stat-bar" aria-hidden="true">
                      <span className="is-home" style={{ width: `${share}%` }} />
                      <span className="is-away" style={{ width: `${100 - share}%` }} />
                    </span>
                  </div>
                );
              })}
            </div>
            {stats.more.length > 0 && (
              <button type="button" className="mc-btn mc-btn-quiet" onClick={() => setAllStats((v) => !v)} aria-expanded={allStats}>
                {allStats ? 'Show fewer stats' : `Show all stats (${stats.key.length + stats.more.length})`}
              </button>
            )}
          </section>
        )}

        <FormGuide form={form} home={home} away={away} />

        {h2h && <HeadToHead h2h={h2h} home={home} away={away} kits={kits} />}

      </div>

      <div className="mc-ov-side">
        {top && (
          <section className="mc-section" aria-labelledby="mc-top">
            <h3 id="mc-top" className="mc-h">Top performer</h3>
            <div className="mc-top">
              <PlayerPhoto name={top.name} src={top.image || photoFor({ name: top.name })} size={56} lookup={false} className="mc-top-img" />
              <div className="mc-top-info">
                <span className="mc-top-name">{player({ id: top.id, name: top.name }, top.teamId)}</span>
                <span className="mc-top-meta">{top.team} · {top.reason}</span>
              </div>
              {top.estimated
                ? <span className={`mc-rate is-best is-${ratingBand(Number(top.rating))}`} title="Our estimate from ESPN match stats, not an official rating">{top.rating}</span>
                : <span className="mc-badge" title="Made-up rating for fun, not official data">Fun rating {top.rating}</span>}
            </div>
          </section>
        )}

        {hasRatings && (
          <PlayerRatings ratings={ratings} lineups={lineups} events={events} nowMinute={nowMinute} home={home} away={away} isLive={isLive} renderPlayer={player} photoFor={photoFor} />
        )}

        {!hasRatings && hasLineups && <Lineups lineups={lineups} home={home} away={away} renderPlayer={player} />}

        {leaders.length > 0 && (
          <section className="mc-section" aria-labelledby="mc-leaders">
            <h3 id="mc-leaders" className="mc-h">{isFinished ? 'Best in this match' : 'Season leaders'}</h3>
            <div className="mc-leaders">
              {leaders.map((t) => (
                <div key={t.team?.id || t.team?.displayName} className="mc-leaders-team">
                  <span className="mc-leaders-club">{t.team?.displayName}</span>
                  <dl>
                    {(t.leaders || []).filter((c) => c.leaders?.length).map((c) => {
                      const l = c.leaders[0];
                      const full = l.athlete?.displayName || l.athlete?.shortName || '';
                      return (
                        <div key={c.name} className="mc-leader">
                          <dt>{sentenceCase(c.displayName)}</dt>
                          <dd>
                            <span className="mc-leader-who">
                              <PlayerPhoto name={full} src={photoFor({ name: full })} size={28} lookup={false} />
                              {player({ id: l.athlete?.id, name: l.athlete?.shortName || l.athlete?.displayName }, t.team?.id)}
                            </span>
                            <span className="mc-leader-v" title={l.displayValue}>{leaderValue(l.displayValue)}</span>
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              ))}
            </div>
          </section>
        )}

        {isUpcoming && <MatchTable summary={summary} leagueSlug={leagueSlug} home={home} away={away} />}

        <MatchFacts facts={facts} kickoff={match.kickoff} />

      </div>

      {!hasAnything && (
        <p className="mc-empty">
          {isUpcoming ? 'Line-ups and stats show here around kick-off.' : 'ESPN has no details for this match yet.'}
        </p>
      )}

      <section className="mc-section mc-actions" aria-label="More for this match">
        <button type="button" className="mc-btn" onClick={onTactics}>
          <ClipboardList size={16} aria-hidden="true" /> Tactics board
        </button>
        {isFinished && (
          <a
            className="mc-btn"
            href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${match.league || ''} ${home.name} vs ${away.name} highlights`)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <PlayCircle size={16} aria-hidden="true" /> Highlights
          </a>
        )}
        <a className="mc-btn" href={`/og/match/${match.id}.png`} download={`matchday-${match.id}.png`}>
          <Download size={16} aria-hidden="true" /> Share card
        </a>
      </section>
    </div>
  );
}

