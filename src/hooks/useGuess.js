import { useMemo, useState } from 'react';
import { useAppStore } from '../store.js';
import { trackFeature } from '../track.js';
import { answerFor, newGame, play, puzzleNumber, randomAnswer, slotFor } from '../ui/guess.js';

/**
 * The game on screen for one puzzle ('player' or 'team'), saved as it's
 * played: today's, or with `practice` a random one. An open page stays on the
 * day it started: a game isn't swapped at midnight. `newDay` is true once
 * another puzzle is waiting; `next` opens it (in practice, a new game).
 */
export function useGuess(kind, data, now, practice = false) {
  const slot = slotFor(kind, practice);
  const saved = useAppStore((s) => s.guess[slot]);
  const setGuess = useAppStore((s) => s.setGuess);
  const today = puzzleNumber(now);
  const [n, setN] = useState(today);
  const ids = data.answers[kind];
  const daily = answerFor(kind, n, ids);
  // The first practice game, until a guess saves it.
  const [first] = useState(() => randomAnswer(ids, [daily]));

  const game = useMemo(() => {
    const known = kind === 'player' ? data.playerById : data.teamById;
    // A started game keeps its answer even if the player list changes during the day.
    const usable = saved.game && known.has(saved.game.answer);
    if (practice) return usable ? saved.game : newGame(saved.stats.played + 1, first);
    return usable && saved.game.n === n ? saved.game : newGame(n, daily);
  }, [saved, n, kind, data, practice, first, daily]);

  return {
    game,
    stats: saved.stats,
    newDay: !practice && today > n,
    next: () => {
      if (practice) setGuess(slot, { game: newGame(game.n + 1, randomAnswer(ids, [daily, game.answer])), stats: saved.stats });
      else setN(today);
    },
    guess: (id) => {
      if (!game.guesses.length) trackFeature(practice ? 'guess:practice' : `guess:${kind}`);
      setGuess(slot, play({ game, stats: saved.stats }, id));
    },
    takeHint: () => setGuess(slot, { game: { ...game, hint: true }, stats: saved.stats }),
  };
}
