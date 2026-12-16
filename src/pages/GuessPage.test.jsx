import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithApp } from '../test/render.jsx';
import { useAppStore } from '../store.js';
import raw from '../data/guess.js';
import { answerFor, hintFor, puzzleNumber, readGuessData } from '../ui/guess.js';
import GuessPage from './GuessPage.jsx';

vi.mock('../api.js', async (importOriginal) => ({ ...(await importOriginal()), fetchPlayerPhoto: vi.fn(async () => '') }));
vi.mock('../track.js', () => ({ trackFeature: vi.fn(), trackOpen: vi.fn() }));

const data = readGuessData(raw);
const today = (kind) => answerFor(kind, puzzleNumber(), data.answers[kind]);

async function guess(item) {
  await userEvent.type(screen.getByRole('combobox'), item.name);
  await userEvent.click(screen.getAllByRole('option').find((o) => within(o).queryByText(item.name)));
}

describe('Daily guessing game', () => {
  beforeEach(() => useAppStore.setState(useAppStore.getInitialState(), true));

  it('player: a wrong guess shows how it compares, the right one wins and is remembered', async () => {
    const answer = data.playerById.get(today('player'));
    const wrong = data.players.find((p) => p.id !== answer.id && p.team.id !== answer.team.id);
    const { unmount } = renderWithApp(<GuessPage kind="player" />, { route: '/guess' });
    expect(screen.queryByText(answer.name)).toBeNull();

    await guess(wrong);
    expect(screen.getByRole('status')).toHaveTextContent('Not the answer. 5 guesses left.');
    expect(screen.getByText(new RegExp(`Club ${wrong.team.name}, wrong`))).toBeInTheDocument();

    await guess(answer);
    expect(screen.getByText('Got it in 2 of 6')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: answer.name })).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('link', { name: 'Now guess the team' })).toHaveAttribute('href', '/guess/team');

    unmount();
    renderWithApp(<GuessPage kind="player" />, { route: '/guess' });
    expect(screen.getByText('Got it in 2 of 6')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('matchday-storage')).state.guess.player.stats).toMatchObject({ played: 1, won: 1, streak: 1 });
  });

  it('player: initials on offer after three wrong guesses', async () => {
    const answer = data.playerById.get(today('player'));
    const wrong = data.players.filter((p) => p.id !== answer.id).slice(0, 3);
    renderWithApp(<GuessPage kind="player" />, { route: '/guess' });
    await guess(wrong[0]);
    await guess(wrong[1]);
    expect(screen.queryByRole('button', { name: /initials/ })).toBeNull();
    await guess(wrong[2]);
    await userEvent.click(screen.getByRole('button', { name: /initials/ }));
    expect(screen.getByText(hintFor(answer))).toBeInTheDocument();
  });

  it('team: each wrong guess names a player, and six end it', async () => {
    const answer = data.teamById.get(today('team'));
    const clues = answer.clues.map((id) => data.playerById.get(id).name);
    const wrong = data.teams.filter((t) => t.id !== answer.id).slice(0, 6);
    renderWithApp(<GuessPage kind="team" />, { route: '/guess/team' });
    expect(screen.queryByText(clues[0])).toBeNull();
    await guess(wrong[0]);
    expect(screen.getByText(clues[0])).toBeInTheDocument();
    expect(screen.queryByText(clues[1])).toBeNull();
    for (const t of wrong.slice(1)) await guess(t);
    expect(screen.getByText('Out of guesses. It was')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: answer.name })).toBeInTheDocument();
    expect(screen.getByText(clues[4])).toBeInTheDocument();
  });

  it('practice: play again and again, without touching the daily record', async () => {
    renderWithApp(<GuessPage kind="team" />, { route: '/guess/team?practice=1' });
    const answerNow = () => data.teamById.get(useAppStore.getState().guess['team-practice'].game.answer);
    const daily = today('team');
    await guess(data.teamById.get(daily)); // never the practice answer
    expect(screen.getByRole('status')).toHaveTextContent('Not the answer');
    const first = answerNow();
    await guess(first);
    expect(screen.getByText('Top corner!')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Share result' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Play another' }));
    expect(screen.getByRole('combobox')).toBeInTheDocument();
    expect(answerNow().id).not.toBe(first.id);
    const { team, 'team-practice': practice } = useAppStore.getState().guess;
    expect(team).toMatchObject({ game: null, stats: { played: 0, streak: 0 } });
    expect(practice.stats).toMatchObject({ played: 1, won: 1 });
  });

  it('keyboard: arrows and Enter make the guess, and an unknown name says so', async () => {
    renderWithApp(<GuessPage kind="team" />, { route: '/guess/team' });
    const box = screen.getByRole('combobox');
    await userEvent.type(box, 'zzzz');
    expect(screen.getByText(/No team by that name/)).toBeInTheDocument();
    await userEvent.clear(box);
    await userEvent.type(box, 'real');
    const second = screen.getAllByRole('option')[1];
    await userEvent.keyboard('{ArrowDown}');
    expect(second).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{Enter}');
    expect(useAppStore.getState().guess.team.game.guesses).toHaveLength(1);
  });
});
