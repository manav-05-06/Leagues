import { Link } from 'react-router-dom';
import ShareButton from '../ShareButton.jsx';
import Confetti from './Confetti.jsx';
import { cheerFor, guessShareText, TRIES } from '../../ui/guess.js';
import { LEAGUE_LONG } from '../../ui/guessLeagues.js';
import { darkCrest } from '../../ui/crest.js';
import { paths } from '../../routes.js';

/**
 * The answer once the game is over. `justNow`: it ended on this visit, so a
 * win gets its confetti. `otherDone`: today's other puzzle is finished too.
 */
export default function GuessResult({ kind, data, game, now, practice, justNow, otherDone, onNext, children }) {
  const won = game.done === 'won';
  const item = kind === 'player' ? data.playerById.get(game.answer) : data.teamById.get(game.answer);
  const club = kind === 'player' ? item.team : item;
  const other = kind === 'player' ? 'team' : 'player';
  return (
    <section className={`gs-result ${won ? 'is-won' : ''}`} style={{ '--club': `#${club.color}`, '--club-2': `#${club.alt}` }} aria-labelledby="gs-result-h">
      {won && justNow && <Confetti colors={[`#${club.color}`, `#${club.alt}`, 'var(--accent)', '#ffffff']} />}
      <p className="gs-cheer">{cheerFor(game)}</p>
      <p className="gs-result-top">{won ? `Got it in ${game.guesses.length} of ${TRIES}` : 'Out of guesses. It was'}</p>
      <div className="gs-answer">
        <img src={darkCrest(club.logo, 128)} alt="" width="64" height="64" />
        <div>
          <h2 id="gs-result-h">
            <Link to={kind === 'player' ? paths.player(item) : paths.team(item)}>{item.name}</Link>
          </h2>
          <p>{kind === 'player' ? club.name : LEAGUE_LONG[item.league]}</p>
        </div>
      </div>
      <div className="gs-result-actions">
        {practice ? (
          <>
            <button type="button" className="gs-btn is-main" onClick={onNext}>Play another</button>
            <Link to={paths.guess(kind)} className="gs-btn">Today’s puzzle</Link>
          </>
        ) : (
          <>
            <ShareButton
              copyText
              label="Share result"
              what="guess"
              className="gs-btn is-main"
              path={paths.guess(kind)}
              title={`Guess the ${kind}`}
              text={guessShareText(kind, game, data, now)}
            />
            {!otherDone && <Link to={paths.guess(other)} className="gs-btn">Now guess the {other}</Link>}
            <Link to={paths.guess(kind, true)} className="gs-btn">Keep playing</Link>
          </>
        )}
      </div>
      {children}
    </section>
  );
}
