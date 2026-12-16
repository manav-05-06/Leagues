import GuessInput from './GuessInput.jsx';
import Shirt from './Shirt.jsx';
import { lineUp } from '../../ui/guess.js';
import { LEAGUE_LONG, POSITIONS } from '../../ui/guessLeagues.js';
import { darkCrest, sizedLogo } from '../../ui/crest.js';

/** A whole pitch, drawn upright (phones) or lying down (wide screens). */
function PitchLines({ wide }) {
  const lines = (
    <g fill="none" stroke="rgba(255,255,255,.32)" strokeWidth="0.35">
      <rect x="1" y="1" width="103" height="66" />
      <path d="M52.500 1v66M1 14h16.500v40H1M104 14H87.500v40H104M1 25h5.500v18H1M104 25h-5.500v18H104" />
      <circle cx="52.500" cy="34" r="9.150" />
    </g>
  );
  return (
    <svg className={wide ? 'gs-lines is-wide' : 'gs-lines is-tall'} viewBox={wide ? '0 0 105 68' : '0 0 68 105'} preserveAspectRatio="none" aria-hidden="true">
      {wide ? lines : <g transform="translate(0 105) rotate(-90)">{lines}</g>}
    </svg>
  );
}

/** Guess the team: five of its players on the pitch, whose names come out one for each wrong guess. `children`: the result, once it's over. */
export default function TeamBoard({ data, game, onGuess, children }) {
  const answer = data.teamById.get(game.answer);
  const named = game.done ? answer.clues.length : game.guesses.length;
  const players = answer.clues.map((id) => data.playerById.get(id));
  return (
    <div className="gs-team">
      <div className="gs-col">
        {children}
        {!game.done && (
          <GuessInput
            list={data.teams}
            exclude={game.guesses}
            label="Guess a team"
            placeholder="Type a team’s name"
            nothing="No team by that name in the top five leagues."
            detail={(t) => LEAGUE_LONG[t.league]}
            onGuess={onGuess}
          />
        )}
        {game.guesses.length > 0 ? (
          <ol className="gs-teams" aria-label="Your guesses">
            {game.guesses.map((id) => data.teamById.get(id)).filter(Boolean).map((t) => {
              const right = t.id === game.answer;
              const near = t.league === answer.league;
              return (
                <li key={t.id}>
                  <img src={darkCrest(t.logo, 64)} alt="" width="28" height="28" />
                  <span className="gs-name">{t.name}</span>
                  <span className={`gs-verdict is-${right ? 'yes' : near ? 'near' : 'no'}`}>
                    {right ? 'Right!' : near ? 'Right league' : 'Wrong league'}
                  </span>
                </li>
              );
            })}
          </ol>
        ) : <p className="gs-tip">Five players, one club. Use their countries, positions and shirt numbers.</p>}
      </div>

      <div className="gs-pitch">
        <PitchLines />
        <PitchLines wide />
        <ul aria-label="The team’s players">
          {lineUp(players).map(({ player: p, along, across }) => {
            const shown = players.indexOf(p) < named;
            return (
              <li key={p.id} style={{ '--along': along, '--across': across }}>
                <span className="sr-only">{`Shirt ${p.number}, ${POSITIONS[p.pos]}, ${p.country}: `}</span>
                <Shirt team={game.done ? answer : null} number={p.number} />
                <span className="gs-tag">
                  {p.flag && <img src={sizedLogo(p.flag, 64)} alt="" width="18" height="18" />}
                  {shown ? <strong className="gs-revealed">{p.name}</strong> : <span title={p.country}><span aria-hidden="true">?</span><span className="sr-only">name hidden</span></span>}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
