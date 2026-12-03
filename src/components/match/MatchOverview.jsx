import { useMemo, useState } from 'react';
import { ClipboardList, Download, PlayCircle } from 'lucide-react';
import { matchStats, homeShare, topPerformer, sentenceCase, leaderValue } from '../../ui/matchCentre.js';
import { BallIcon, CardIcon } from './MatchIcons';

/**
 * Overview tab: key moments, stats, top performer, last meetings, season
 * leaders, then actions. Each section hides itself when ESPN has no data.
 */
export default function MatchOverview({ summary, match, home, away, moments, kits, leagueSlug, onPlayerClick, onTactics }) {
  const stats = useMemo(() => matchStats(summary?.boxscore), [summary]);
  const [allStats, setAllStats] = useState(false);
  const isFinished = match.status === 'finished';
  const isUpcoming = match.status === 'upcoming';

  const top = useMemo(
    () => (isFinished ? topPerformer({ moments, leaders: summary?.leaders, home, away, score: match.score }) : null),
    [isFinished, moments, summary, home, away, match.score],
  );
  const meetings = (summary?.seasonseries?.[0]?.events || []).slice(0, 5);
  const leaders = summary?.leaders || [];

  const player = (p, teamId) => {
    if (!p?.name) return <span>Unknown</span>;
    if (!p.id || !onPlayerClick) return <span>{p.name}</span>;
    return (
      <button type="button" className="mc-link" onClick={() => onPlayerClick(p.id, teamId, leagueSlug)}>
        {p.name}
      </button>
    );
  };

  const hasAnything = moments.length || stats.key.length || top || meetings.length || leaders.length;

  return (
    <div className="mc-overview" style={{ '--home': kits.home, '--away': kits.away }}>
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

      {top && (
        <section className="mc-section" aria-labelledby="mc-top">
          <h3 id="mc-top" className="mc-h">Top performer</h3>
          <div className="mc-top">
            {top.image
              ? <img src={top.image} alt="" className="mc-top-img" loading="lazy" />
              : <span className="mc-top-img mc-top-initials" aria-hidden="true">{initials(top.name)}</span>}
            <div className="mc-top-info">
              <span className="mc-top-name">{player({ id: top.id, name: top.name }, top.teamId)}</span>
              <span className="mc-top-meta">{top.team} · {top.reason}</span>
            </div>
            <span className="mc-badge" title="Made-up rating for fun, not official data">Fun rating {top.rating}</span>
          </div>
        </section>
      )}

      {meetings.length > 0 && (
        <section className="mc-section" aria-labelledby="mc-h2h">
          <h3 id="mc-h2h" className="mc-h">Last meetings</h3>
          <ul className="mc-h2h">
            {meetings.map((ev) => {
              const h = ev.competitors?.find((c) => c.homeAway === 'home');
              const a = ev.competitors?.find((c) => c.homeAway === 'away');
              const date = ev.date ? new Date(ev.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
              return (
                <li key={ev.id} className="mc-h2h-row">
                  <span className="mc-h2h-date">{date}</span>
                  <span className={`mc-h2h-team is-home ${h?.winner ? 'is-win' : ''}`}>{h?.team?.abbreviation || h?.team?.displayName}</span>
                  <span className="mc-h2h-score">{h?.score ?? '–'}–{a?.score ?? '–'}</span>
                  <span className={`mc-h2h-team ${a?.winner ? 'is-win' : ''}`}>{a?.team?.abbreviation || a?.team?.displayName}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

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
                    return (
                      <div key={c.name} className="mc-leader">
                        <dt>{sentenceCase(c.displayName)}</dt>
                        <dd>
                          {player({ id: l.athlete?.id, name: l.athlete?.shortName || l.athlete?.displayName }, t.team?.id)}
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

function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}
