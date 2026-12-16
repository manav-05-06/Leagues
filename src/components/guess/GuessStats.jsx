import { currentStreak } from '../../ui/guess.js';

/** Games, wins and streaks on this device, and how many guesses the wins took. */
export default function GuessStats({ stats, game, practice }) {
  const most = Math.max(1, ...stats.tries);
  const tiles = [
    ['Played', stats.played],
    ['Won', stats.played ? `${Math.round((100 * stats.won) / stats.played)}%` : '–'],
    ['Streak', currentStreak(stats, game.n)],
    ['Best', stats.best],
  ];
  return (
    <section className="gs-box" aria-labelledby="gs-stats-h">
      <h2 id="gs-stats-h">{practice ? 'Practice record' : 'Your record'}</h2>
      <dl className="gs-numbers">
        {tiles.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {stats.won > 0 && (
        <ol className="gs-spread" aria-label="Wins by number of guesses">
          {stats.tries.map((n, i) => (
            <li key={i} className={game.done === 'won' && game.guesses.length === i + 1 ? 'is-today' : undefined}>
              <span aria-hidden="true">{i + 1}</span>
              <span className="sr-only">{i + 1} {i ? 'guesses' : 'guess'}: {n}</span>
              <span className="gs-spread-bar" style={{ width: `${Math.max(8, (100 * n) / most)}%` }} aria-hidden="true">{n}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
