import { Lightbulb } from 'lucide-react';
import GuessInput from './GuessInput.jsx';
import MysteryCard from './MysteryCard.jsx';
import { comparePlayers, HINT_AFTER, TRIES } from '../../ui/guess.js';
import { LEAGUE_SHORT } from '../../ui/guessLeagues.js';
import { darkCrest, sizedLogo } from '../../ui/crest.js';

const SAYS = { yes: 'right', near: 'close', no: 'wrong' };
const LABELS = ['Country', 'League', 'Club', 'Position', 'Age', 'Shirt'];

const spoken = (c) => `${c.label} ${c.key === 'league' ? LEAGUE_SHORT[c.value] : c.value}, ${SAYS[c.result]}`
  + `${c.dir ? `, the answer is ${c.dir === 'up' ? 'higher' : 'lower'}` : ''}`;

function Tile({ clue }) {
  const { key, value, image, result, dir } = clue;
  return (
    <span className={`gs-tile is-${result}`} title={key === 'league' ? undefined : String(value)}>
      {image
        ? <img src={key === 'club' ? darkCrest(image, 64) : sizedLogo(image, 64)} alt="" width="30" height="30" />
        : <b>{key === 'league' ? LEAGUE_SHORT[value] : value}</b>}
      {image && <small>{value}</small>}
      {dir && <i>{dir === 'up' ? '▲' : '▼'}</i>}
    </span>
  );
}

/** Guess the player: the mystery card, and a row of six tiles for each guess. `children`: the result, once it's over. */
export default function PlayerBoard({ data, game, now, fresh, onGuess, onHint, children }) {
  const answer = data.playerById.get(game.answer);
  const left = TRIES - game.guesses.length;
  return (
    <div className="gs-player">
      <MysteryCard data={data} game={game} now={now} />
      <div className="gs-col">
        {children}
        {!game.done && (
          <GuessInput
            list={data.players}
            exclude={game.guesses}
            label="Guess a player"
            placeholder="Type a player’s name"
            nothing="No player by that name in the top five leagues."
            detail={(p) => p.team.short}
            onGuess={onGuess}
          />
        )}
        {!game.done && !game.hint && game.guesses.length >= HINT_AFTER && (
          <button type="button" className="gs-hint-btn" onClick={onHint}><Lightbulb size={18} aria-hidden="true" /> Show his initials</button>
        )}

        <div className="gs-board">
          <div className="gs-labels" aria-hidden="true">{LABELS.map((l) => <span key={l}>{l}</span>)}</div>
          <ol>
            {game.guesses.map((id) => data.playerById.get(id)).filter(Boolean).map((p) => {
              const clues = comparePlayers(p, answer, now);
              return (
                <li key={p.id} className={fresh === p.id ? 'is-fresh' : undefined}>
                  <span className="gs-name">{p.name}</span>
                  <span className="sr-only">{clues.map(spoken).join('. ')}</span>
                  <span className="gs-tiles" aria-hidden="true">{clues.map((c) => <Tile key={c.key} clue={c} />)}</span>
                </li>
              );
            })}
          </ol>
          {!game.done && Array.from({ length: left }, (_, i) => (
            <div key={i} className="gs-tiles is-empty" aria-hidden="true">{LABELS.map((l) => <span key={l} className="gs-tile" />)}</div>
          ))}
        </div>
      </div>
    </div>
  );
}
