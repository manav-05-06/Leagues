import PlayerPhoto from '../PlayerPhoto.jsx';
import Shirt from './Shirt.jsx';
import { ageOn, hintFor, knownSoFar } from '../../ui/guess.js';
import { LEAGUE_LONG, POSITIONS } from '../../ui/guessLeagues.js';
import { darkCrest, sizedLogo } from '../../ui/crest.js';

function Fact({ label, value }) {
  return <div className={value ? 'is-known' : undefined}><dt>{label}</dt><dd>{value || '?'}</dd></div>;
}

/**
 * The mystery player's card, filled in by what the guesses have given away:
 * his shirt in the club's colours, badge, flag, number. Turns over to show
 * him when the game is over.
 */
export default function MysteryCard({ data, game, now }) {
  const answer = data.playerById.get(game.answer);
  const guessed = game.guesses.map((id) => data.playerById.get(id)).filter(Boolean);
  const known = knownSoFar(guessed, answer, now);
  const over = Boolean(game.done);
  return (
    <div className={`gs-card ${over ? 'is-over' : ''}`}>
      <div className="gs-card-turn">
        <section className="gs-face gs-front" aria-label="What you know so far" inert={over}>
          <div className="gs-portrait">
            <span className="gs-corner">
              {known.country?.flag
                ? <img key="flag" src={sizedLogo(known.country.flag, 64)} alt="" width="34" height="34" />
                : <i>?</i>}
            </span>
            <span className="gs-corner is-right">
              {known.club ? <img src={darkCrest(known.club.logo, 96)} alt="" width="38" height="38" /> : <i>?</i>}
            </span>
            <span className="gs-head" aria-hidden="true">?</span>
            <Shirt team={known.club} number={known.numberExact ?? '?'} />
          </div>
          <p className="gs-plate">{game.hint ? hintFor(answer) : 'Mystery player'}</p>
          <dl>
            <Fact label="Country" value={known.country?.name || known.continent} />
            <Fact label="Club" value={known.club?.short || (known.league && LEAGUE_LONG[known.league])} />
            <Fact label="Position" value={known.pos && POSITIONS[known.pos]} />
            <Fact label="Age" value={known.age} />
            <Fact label="Shirt" value={known.number} />
          </dl>
        </section>
        <section className="gs-face gs-back" aria-label="The answer" inert={!over}>
          {over && (
            <>
              <div className="gs-portrait" style={{ '--club': `#${answer.team.color}` }}>
                <span className="gs-corner">{answer.flag && <img src={sizedLogo(answer.flag, 64)} alt="" width="34" height="34" />}</span>
                <span className="gs-corner is-right"><img src={darkCrest(answer.team.logo, 96)} alt="" width="38" height="38" /></span>
                <PlayerPhoto name={answer.name} year={Number(answer.born.slice(0, 4))} size={150} />
              </div>
              <p className="gs-plate">{answer.name}</p>
              <dl>
                <Fact label="Country" value={answer.country} />
                <Fact label="Club" value={answer.team.short} />
                <Fact label="Position" value={POSITIONS[answer.pos]} />
                <Fact label="Age" value={String(ageOn(answer.born, now))} />
                <Fact label="Shirt" value={answer.number ? String(answer.number) : '–'} />
              </dl>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
