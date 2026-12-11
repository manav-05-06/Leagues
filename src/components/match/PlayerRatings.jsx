import { useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown } from 'lucide-react';
import { byRating, ratingBand, BASE_RATING } from '../../ui/playerRatings.js';
import { recentChange } from '../../ui/commentary.js';
import PlayerPhoto from '../PlayerPhoto';
import { BallIcon, CardIcon } from './MatchIcons';
import { Bench } from './MatchExtras';

const RATING_NOTE = 'Our estimate from ESPN match stats (goals, assists, shots, saves, cards, goals conceded, result). Not an official rating. Tap a rating to see how it was built.';
const TREND_WINDOW = 10;

const signed = (v, digits = 2) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(digits)}`;

/** Rating chip: coloured by band, "–" when the player was on too briefly. A button when it opens the breakdown. */
export function RatingChip({ rating, best, open, onToggle, controls }) {
  const cls = `mc-rate is-${ratingBand(rating)} ${best ? 'is-best' : ''}`;
  const text = rating == null ? '–' : rating.toFixed(1);
  const label = rating == null ? 'Not rated' : `Rating ${text}${best ? ', best on the pitch' : ''}`;
  if (!onToggle || rating == null) return <span className={cls} aria-label={label}>{text}</span>;
  return (
    <button type="button" className={`${cls} mc-rate-btn`} aria-label={`${label}. Show how it was built`}
      aria-expanded={open} aria-controls={controls} onClick={onToggle}>
      {text}
      <ChevronDown size={11} aria-hidden="true" className="mc-rate-caret" />
    </button>
  );
}

/**
 * Player ratings for both teams: starters in line-up order then subs, or
 * sorted by rating. Shows goals, assists, cards and sub minutes per player.
 */
export default function PlayerRatings({ ratings, lineups = {}, events, nowMinute, home, away, isLive, renderPlayer, photoFor }) {
  const [sort, setSort] = useState('lineup');
  const [open, setOpen] = useState(null);
  const sides = [
    { key: 'home', team: home, list: ratings.home },
    { key: 'away', team: away, list: ratings.away },
  ].filter((s) => s.list.length);

  return (
    <section className="mc-section" aria-labelledby="mc-ratings">
      <div className="mc-h-row">
        <h3 id="mc-ratings" className="mc-h">Player ratings{isLive ? ' (live)' : ''}</h3>
        <div className="mc-seg" role="group" aria-label="Sort players">
          <button type="button" aria-pressed={sort === 'lineup'} onClick={() => setSort('lineup')}>Line-up</button>
          <button type="button" aria-pressed={sort === 'rating'} onClick={() => setSort('rating')}>Rating</button>
        </div>
      </div>
      <p className="mc-note">{RATING_NOTE}</p>
      <div className="mc-ratings">
        {sides.map(({ key, team, list }) => {
          const rows = sort === 'rating' ? byRating(list) : list;
          const firstSub = sort === 'lineup' ? rows.findIndex((p) => !p.starter) : -1;
          return (
            <div key={key} className={`mc-ratings-team is-${key}`}>
              <span className="mc-ratings-club">
                {team.name}
                {lineups[key]?.formation && <span className="mc-formation">{lineups[key].formation}</span>}
              </span>
              <ol className="mc-ratings-list">
                {rows.map((p, i) => {
                  const ev = events?.get(p.id) || [];
                  const trend = isLive && p.rating != null && nowMinute != null ? recentChange(ev, nowMinute - TREND_WINDOW) : 0;
                  const isOpen = open === p.id;
                  const panelId = `mc-rb-${p.id}`;
                  return (
                    <li key={p.id} className={`mc-rating-row ${i === firstSub && i > 0 ? 'is-first-sub' : ''}`}>
                      <span className="mc-rating-face">
                        <PlayerPhoto name={p.name} src={photoFor?.({ name: p.name }) || ''} size={32} lookup={false} />
                        {p.jersey != null && p.jersey !== '' && <span className="mc-rating-num" aria-label={`Shirt ${p.jersey}`}>{p.jersey}</span>}
                      </span>
                      <span className="mc-rating-who">
                        <span className="mc-rating-name">{renderPlayer({ id: p.id, name: p.short || p.name }, team.id)}</span>
                        <PlayerBadges p={p} />
                      </span>
                      <span className="mc-rating-right">
                        {trend !== 0 && (
                          <span className={`mc-trend ${trend > 0 ? 'is-up' : 'is-down'}`}
                            title={`Change in the last ${TREND_WINDOW} minutes`}>
                            {trend > 0 ? <ArrowUp size={10} aria-hidden="true" /> : <ArrowDown size={10} aria-hidden="true" />}
                            <span className="sr-only">{trend > 0 ? 'Up' : 'Down'} in the last {TREND_WINDOW} minutes by </span>
                            {Math.abs(trend).toFixed(1)}
                          </span>
                        )}
                        <RatingChip rating={p.rating} best={ratings.best?.id === p.id} open={isOpen}
                          controls={panelId} onToggle={() => setOpen(isOpen ? null : p.id)} />
                      </span>
                      {isOpen && <Breakdown id={panelId} p={p} events={ev} />}
                    </li>
                  );
                })}
              </ol>
              <Bench list={lineups[key]?.bench?.filter((b) => !b.subbedIn)} label="Unused subs" />
            </div>
          );
        })}
      </div>
    </section>
  );
}

function PlayerBadges({ p }) {
  const s = p.stats;
  const items = [];
  for (let i = 0; i < s.goals; i += 1) items.push(<span key={`g${i}`} role="img" aria-label="Goal"><BallIcon className="mc-mini-ball" /></span>);
  if (s.assists) items.push(<span key="a" className="mc-mini-txt" title={`${s.assists} assist${s.assists > 1 ? 's' : ''}`}>{s.assists > 1 ? `${s.assists}A` : 'A'}</span>);
  if (s.ownGoals) items.push(<span key="og" className="mc-mini-txt">OG</span>);
  if (s.yellow) items.push(<span key="y" role="img" aria-label="Yellow card"><CardIcon colour="yellow" /></span>);
  if (s.red) items.push(<span key="r" role="img" aria-label="Red card"><CardIcon colour="red" /></span>);
  if (p.onAt) items.push(<span key="on" className="mc-mini-sub is-on" title={p.onFor ? `On for ${p.onFor}` : 'Came on'}><ArrowUp size={11} aria-hidden="true" />{p.onAt}</span>);
  if (p.offAt && !s.red) items.push(<span key="off" className="mc-mini-sub is-off" title={p.offFor ? `Off for ${p.offFor}` : 'Went off'}><ArrowDown size={11} aria-hidden="true" />{p.offAt}</span>);
  if (!items.length) return null;
  return <span className="mc-rating-badges">{items}</span>;
}

/** Substitutions, in the same two-sided layout as key moments. */
export function Substitutions({ subs, home, away, renderPlayer }) {
  return (
    <section className="mc-section" aria-labelledby="mc-subs">
      <h3 id="mc-subs" className="mc-h">Substitutions</h3>
      <ol className="mc-moments mc-subs">
        {subs.map((s) => {
          const teamId = s.side === 'home' ? home.id : away.id;
          const content = (
            <span className="mc-sub-body">
              <span className="mc-sub-on">
                <ArrowUp size={13} aria-label="On" />
                {renderPlayer(s.on, teamId)}
              </span>
              {s.off.name && (
                <span className="mc-sub-off">
                  <ArrowDown size={13} aria-label="Off" />
                  {s.off.name}
                </span>
              )}
            </span>
          );
          return (
            <li key={s.key} className={`mc-moment is-${s.side}`}>
              <span className="mc-moment-side">{s.side === 'home' && content}</span>
              <span className="mc-moment-mid">
                <span className="mc-moment-min">{s.minute}</span>
              </span>
              <span className="mc-moment-side">{s.side === 'away' && content}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * How a rating was built: the base, each stat times its weight, and the
 * minutes it happened from the commentary when ESPN has them.
 */
function Breakdown({ id, p, events }) {
  const minutesFor = (key) => events.filter((e) => e.key === key).map((e) => e.label).filter(Boolean);
  const raw = p.breakdown.reduce((s, i) => s + i.delta, BASE_RATING);
  const clamped = Math.abs(raw - p.rating) > 0.06;
  return (
    <div id={id} className="mc-breakdown">
      <table>
        <caption className="sr-only">How {p.name}&apos;s rating was built</caption>
        <tbody>
          <tr className="is-base"><th scope="row">Starting point</th><td /><td>{BASE_RATING.toFixed(2)}</td></tr>
          {p.breakdown.map((item) => {
            const mins = minutesFor(item.key);
            return (
              <tr key={item.key} className={item.delta >= 0 ? 'is-up' : 'is-down'}>
                <th scope="row">
                  {item.label}{item.count > 1 ? ` ×${item.count}` : ''}
                  {item.key === 'result' && <span className="mc-breakdown-min"> ({p.minutes} min played)</span>}
                </th>
                <td className="mc-breakdown-min">{mins.join(', ')}</td>
                <td>{signed(item.delta)}</td>
              </tr>
            );
          })}
          {!p.breakdown.length && <tr><th scope="row" colSpan={3} className="mc-breakdown-min">Nothing recorded yet.</th></tr>}
          <tr className="is-total"><th scope="row">Rating</th><td>{clamped ? 'kept within 3–10' : ''}</td><td>{p.rating.toFixed(1)}</td></tr>
        </tbody>
      </table>
    </div>
  );
}
