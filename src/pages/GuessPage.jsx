import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import raw from '../data/guess.js';
import PageHead from '../components/layout/PageHead.jsx';
import PlayerBoard from '../components/guess/PlayerBoard.jsx';
import TeamBoard from '../components/guess/TeamBoard.jsx';
import GuessResult from '../components/guess/GuessResult.jsx';
import Lights from '../components/guess/Lights.jsx';
import GuessStats from '../components/guess/GuessStats.jsx';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import { useNow } from '../hooks/useBeatModel.js';
import { useGuess } from '../hooks/useGuess.js';
import { useAppStore } from '../store.js';
import { nextPuzzleAt, puzzleNumber, readGuessData, TRIES } from '../ui/guess.js';
import { countdownParts } from '../ui/matchFormat.js';
import { paths } from '../routes.js';
import './GuessPage.css';

const data = readGuessData(raw);

function HowTo({ kind }) {
  return (
    <section className="gs-box gs-how" aria-labelledby="gs-how-h">
      <h2 id="gs-how-h">How to play</h2>
      {kind === 'player' ? (
        <>
          <p>Find today’s player in {TRIES} guesses. He plays in the Premier League, La Liga, Serie A, Bundesliga or Ligue 1.</p>
          <ul>
            <li><span className="gs-key is-yes" aria-hidden="true" /><span><strong>Green:</strong> that’s right.</span></li>
            <li><span className="gs-key is-near" aria-hidden="true" /><span><strong>Yellow:</strong> close. The right continent, or within 2 for age and shirt number.</span></li>
            <li><span className="gs-key is-no" aria-hidden="true" /><span><strong>Grey:</strong> wrong.</span></li>
            <li><span className="gs-key" aria-hidden="true">▲</span><span>The answer is higher. ▼ means lower.</span></li>
          </ul>
        </>
      ) : (
        <p>These five play for the same club. Name it in {TRIES} guesses. Each wrong guess reveals a player, the best known last, and tells you if the league is right.</p>
      )}
      <p>A new player and a new team every day at midnight.</p>
    </section>
  );
}

function Game({ kind, practice }) {
  const now = useNow();
  const { game, stats, newDay, next, guess, takeHint } = useGuess(kind, data, now, practice);
  const other = useAppStore((s) => s.guess[kind === 'player' ? 'team' : 'player'].game);
  const otherDone = Boolean(other?.done && other.n === puzzleNumber(now));
  // The guess made just now: only it is animated, not those from an earlier visit.
  const [fresh, setFresh] = useState(null);
  const left = TRIES - game.guesses.length;

  const onGuess = (id) => { guess(id); setFresh(id); };
  const onNext = () => { setFresh(null); next(); };
  const Board = kind === 'player' ? PlayerBoard : TeamBoard;

  return (
    <main className="gs-page">
      <PageHead
        title={`Guess the ${kind}`}
        sub={practice ? 'Practice: play as many as you like. Your daily streak isn’t touched.' : `Puzzle ${game.n}. One a day, the same for everyone.`}
      >
        <nav className="gs-kinds" aria-label="Puzzles">
          <Link to={paths.guess('player', practice)} aria-current={kind === 'player' ? 'page' : undefined}>Player</Link>
          <Link to={paths.guess('team', practice)} aria-current={kind === 'team' ? 'page' : undefined}>Team</Link>
        </nav>
      </PageHead>

      <div className="gs-main">
        <p className="sr-only" role="status">
          {game.done ? (game.done === 'won' ? 'Right!' : 'Out of guesses.') : fresh ? `Not the answer. ${left} ${left === 1 ? 'guess' : 'guesses'} left.` : ''}
        </p>
        <Lights game={game} />
        <Board key={game.n} data={data} game={game} now={now} fresh={fresh} onGuess={onGuess} onHint={takeHint}>
          {game.done && (
            <GuessResult
              kind={kind}
              data={data}
              game={game}
              now={now}
              practice={practice}
              justNow={fresh !== null}
              otherDone={otherDone}
              onNext={onNext}
            >
              {newDay && <button type="button" className="gs-btn is-main" onClick={onNext}>Play today’s puzzle</button>}
              {!practice && !newDay && (
                <p className="gs-next">Next {kind} in <strong>{countdownParts(nextPuzzleAt(now), now).map((p) => `${p.n} ${p.unit}`).join(' ')}</strong></p>
              )}
            </GuessResult>
          )}
        </Board>
      </div>

      <div className="gs-side">
        <GuessStats stats={stats} game={game} practice={practice} />
        <section className="gs-box" aria-labelledby="gs-more-h">
          <h2 id="gs-more-h">{practice ? 'Today’s puzzle' : 'Practice'}</h2>
          <p>{practice ? 'The one everyone gets. It counts for your streak.' : 'Random puzzles, as many as you like. They don’t count for your streak.'}</p>
          <Link to={paths.guess(kind, !practice)} className="gs-btn">{practice ? `Today’s ${kind}` : 'Play practice'}</Link>
        </section>
        <HowTo kind={kind} />
      </div>
    </main>
  );
}

/** The guessing game. kind: 'player' or 'team'. ?practice=1: random puzzles instead of today's. */
export default function GuessPage({ kind }) {
  useDocumentHead({ kind: 'static', page: kind === 'team' ? 'guess-team' : 'guess' });
  const [params] = useSearchParams();
  const practice = params.get('practice') === '1';
  return <Game key={`${kind}-${practice}`} kind={kind} practice={practice} />;
}
