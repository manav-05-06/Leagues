import { formLabel } from '../../ui/matchInfo.js';

/** Last five results per team as W/D/L pills, oldest to newest. */
export function FormGuide({ form, home, away }) {
  const rows = [home, away].filter((t) => form[t.id]?.length);
  if (!rows.length) return null;
  return (
    <section className="mc-section" aria-labelledby="mc-form">
      <div className="mc-h-row">
        <h3 id="mc-form" className="mc-h">Form</h3>
        <span className="mc-legend">Last 5, newest on the right</span>
      </div>
      <div className="mc-form">
        {rows.map((t) => (
          <div key={t.id} className="mc-form-row">
            <span className="mc-form-team">{t.short || t.name}</span>
            <ol className="mc-form-pills" aria-label={`${t.name} last ${form[t.id].length} results`}>
              {form[t.id].map((g) => (
                <li key={g.id || g.date} className={`mc-pill is-${g.result}`} title={formLabel(g)}>
                  <span aria-hidden="true">{g.result}</span>
                  <span className="sr-only">{formLabel(g)}</span>
                </li>
              ))}
            </ol>
            <span className="mc-form-last">
              {(() => {
                const g = form[t.id][form[t.id].length - 1];
                return `${g.score} ${g.venue === 'H' ? 'v' : '@'} ${g.opponentShort}`;
              })()}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Venue, kick-off, attendance and TV. */
export function MatchFacts({ facts, kickoff }) {
  const when = kickoff
    ? new Date(kickoff).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '';
  const items = [
    when && ['Kick-off', when],
    facts.venue && ['Venue', facts.city ? `${facts.venue}, ${facts.city}` : facts.venue],
    facts.attendance && ['Attendance', facts.attendance.toLocaleString()],
    facts.tv.length && [
      facts.tv.every((t) => t.region === facts.tv[0].region) && facts.tv[0].region ? `TV (${facts.tv[0].region})` : 'TV',
      facts.tv.map((t) => t.name).join(', '),
    ],
  ].filter(Boolean);
  if (!items.length) return null;
  return (
    <section className="mc-section" aria-labelledby="mc-facts">
      <h3 id="mc-facts" className="mc-h">Match info</h3>
      <dl className="mc-facts">
        {items.map(([k, v]) => (
          <div key={k} className="mc-fact">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Line-ups by position with formation and bench, for before kick-off. */
export function Lineups({ lineups, home, away, renderPlayer }) {
  const sides = [
    { key: 'home', team: home, l: lineups.home },
    { key: 'away', team: away, l: lineups.away },
  ].filter((s) => s.l);
  if (!sides.length) return null;
  return (
    <section className="mc-section" aria-labelledby="mc-lineups">
      <h3 id="mc-lineups" className="mc-h">Line-ups</h3>
      <div className="mc-ratings">
        {sides.map(({ key, team, l }) => (
          <div key={key} className={`mc-ratings-team is-${key}`}>
            <span className="mc-ratings-club">
              {team.name}
              {l.formation && <span className="mc-formation">{l.formation}</span>}
            </span>
            {l.groups.map((g) => (
              <div key={g.key} className="mc-lineup-group">
                <span className="mc-lineup-label">{g.label}</span>
                <ul className="mc-ratings-list">
                  {g.players.map((p) => (
                    <li key={p.id} className="mc-lineup-row">
                      <span className="mc-rating-num" aria-label={`Shirt ${p.jersey}`}>{p.jersey}</span>
                      <span className="mc-rating-name">{renderPlayer({ id: p.id, name: p.short || p.name }, team.id)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <Bench list={l.bench} />
          </div>
        ))}
      </div>
    </section>
  );
}

/** Substitutes as a comma list. */
export function Bench({ list, label = 'Substitutes' }) {
  if (!list?.length) return null;
  return (
    <p className="mc-bench">
      <span className="mc-lineup-label">{label}</span>
      {list.map((p) => `${p.jersey ? `${p.jersey} ` : ''}${p.short || p.name}`).join(', ')}
    </p>
  );
}

/** Last meetings between the two teams: wins, draws and goals, then each game. */
export function HeadToHead({ h2h, home, away, kits }) {
  const { games, wins, draws, goals } = h2h;
  const total = games.length;
  const hw = wins[home.id] || 0;
  const aw = wins[away.id] || 0;
  const pct = (v) => `${(v / total) * 100}%`;
  const label = (t) => t.short || t.name;
  return (
    <section className="mc-section" aria-labelledby="mc-h2h">
      <div className="mc-h-row">
        <h3 id="mc-h2h" className="mc-h">Head-to-head</h3>
        <span className="mc-legend">Last {total === 1 ? 'meeting' : `${total} meetings`}</span>
      </div>
      <div className="mc-h2h-box">
        <dl className="mc-h2h-sum">
          <div className="is-home">
            <dd>{hw}</dd>
            <dt>{label(home)} {hw === 1 ? 'win' : 'wins'}</dt>
          </div>
          <div className="is-draw">
            <dd>{draws}</dd>
            <dt>{draws === 1 ? 'Draw' : 'Draws'}</dt>
          </div>
          <div className="is-away">
            <dd>{aw}</dd>
            <dt>{label(away)} {aw === 1 ? 'win' : 'wins'}</dt>
          </div>
        </dl>
        <span className="mc-h2h-bar" aria-hidden="true">
          {hw > 0 && <span style={{ width: pct(hw), background: kits.home }} />}
          {draws > 0 && <span className="is-draw" style={{ width: pct(draws) }} />}
          {aw > 0 && <span style={{ width: pct(aw), background: kits.away }} />}
        </span>
        <p className="mc-h2h-goals">
          Goals: {label(home)} {goals[home.id] || 0}, {label(away)} {goals[away.id] || 0}
        </p>
        <ul className="mc-h2h">
          {games.map((g) => {
            const date = g.date ? new Date(g.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
            return (
              <li key={g.id || g.date} className="mc-h2h-row">
                <span className="mc-h2h-when">
                  <span className="mc-h2h-date">{date}</span>
                  {g.competition && <span className="mc-h2h-comp">{g.competition}</span>}
                </span>
                <span className={`mc-h2h-team is-home ${g.winnerId === g.home.id ? 'is-win' : ''}`}>{g.home.short}</span>
                <span className="mc-h2h-score">{g.home.score}–{g.away.score}</span>
                <span className={`mc-h2h-team ${g.winnerId === g.away.id ? 'is-win' : ''}`}>{g.away.short}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
