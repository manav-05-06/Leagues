import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithApp } from '../test/render.jsx';
import { useAppStore } from '../store.js';
import MatchesLayout from './MatchesLayout.jsx';

vi.mock('../hooks/useMatches.js', async (importOriginal) => ({
  ...(await importOriginal()),
  useDayStandings: () => ({}),
  useStandings: () => ({ data: undefined }),
  useHeadToHeadResults: () => null,
  useLiveWindowMatches: () => ({ data: undefined }),
}));

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true);
});

const props = (over = {}) => ({
  matches: [], loading: false, isPlaceholderData: false, isError: false, error: null,
  refetch: vi.fn(), failedLeagues: [], selectedLeague: 'all', selectedSeason: '2026',
  selectedDate: '2026-12-10', onDateChange: vi.fn(), onMatchSelect: vi.fn(), ...over,
});

describe('MatchesLayout when loading fails', () => {
  it('keeps the league chips and date strip, and shows why with a retry', async () => {
    const refetch = vi.fn();
    const error = Object.assign(new Error('The scores provider (ESPN) is refusing requests from your network for now. This usually clears in a few minutes.'), { blocked: true });
    renderWithApp(<MatchesLayout {...props({ isError: true, error, refetch })} />);
    expect(screen.getByText('Unable to load matches')).toBeInTheDocument();
    expect(screen.getByText(/refusing requests from your network/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Competition filter' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /La Liga/ })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Date navigation' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalled();
  });
});

describe('MatchesLayout when the scores may be behind', () => {
  it('shows a note with the last update time, above the list', () => {
    const at = new Date(2026, 11, 10, 21, 42).getTime();
    renderWithApp(<MatchesLayout {...props({ scoresBehind: true, scoresAt: at })} />);
    const note = screen.getByText(/Scores may be a little behind/).closest('[role="status"]');
    expect(note).toHaveTextContent(/Scores may be a little behind \(last updated 21:42\)/);
    expect(screen.getByRole('region', { name: 'Date navigation' })).toBeInTheDocument();
  });

  it('shows nothing when the scores are current', () => {
    renderWithApp(<MatchesLayout {...props()} />);
    expect(screen.queryByText(/Scores may be a little behind/)).not.toBeInTheDocument();
  });
});
