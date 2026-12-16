import { TRIES } from '../../ui/guess.js';

/** Six lights, like a penalty shoot-out: a cross for each miss, a tick for the winner. */
export default function Lights({ game }) {
  const used = game.guesses.length;
  const left = TRIES - used;
  const words = game.done ? null : left === 1 ? 'Last chance' : `${left} guesses left`;
  return (
    <div className={`gs-lights ${left === 1 && !game.done ? 'is-last' : ''}`}>
      <span className="gs-bulbs" aria-hidden="true">
        {Array.from({ length: TRIES }, (_, i) => {
          const hit = game.done === 'won' && i === used - 1;
          const state = i >= used ? (i === used && !game.done ? 'is-next' : '') : hit ? 'is-hit' : 'is-miss';
          return <span key={i} className={state}>{i < used ? (hit ? '✓' : '✕') : ''}</span>;
        })}
      </span>
      {words && <strong>{words}</strong>}
    </div>
  );
}
