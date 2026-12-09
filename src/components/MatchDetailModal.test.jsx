import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithApp, makeMatch } from '../test/render.jsx';
import { useAppStore } from '../store.js';
import { useMatchSummary } from '../hooks/useMatches';
import MatchDetailModal from './MatchDetailModal.jsx';

// The popup's own behaviour is under test; data and the heavy tab contents are stubbed.
vi.mock('../hooks/useMatches', () => ({ useMatchSummary: vi.fn() }));
vi.mock('./analytics/AnalyticsTab', () => ({ default: () => <p>analytics tab</p> }));
vi.mock('./live/LiveMatchView', () => ({ default: () => <p>live tab</p> }));
vi.mock('./match/MatchOverview', () => ({
  default: ({ onTactics }) => (
    <div>
      <p>overview tab</p>
      <button type="button" onClick={onTactics}>Open tactics board</button>
    </div>
  ),
}));

const summaryState = (over = {}) => ({ data: undefined, isLoading: false, error: null, ...over });

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true);
  useMatchSummary.mockReset();
  useMatchSummary.mockReturnValue(summaryState());
});

const tab = (name) => screen.getByRole('tab', { name });

describe('MatchDetailModal', () => {
  it('renders nothing without a match', () => {
    const { container } = renderWithApp(<MatchDetailModal match={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('opens on the overview with the teams in the title', () => {
    renderWithApp(<MatchDetailModal match={makeMatch()} onClose={() => {}} />);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Arsenal v Chelsea');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Arsenal 2-1 Chelsea');
    expect(tab('Overview')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('overview tab')).toBeInTheDocument();
  });

  it('opens a live match on the live tab', () => {
    renderWithApp(<MatchDetailModal match={makeMatch({ status: 'live' })} onClose={() => {}} />);
    expect(tab('Live')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('live tab')).toBeInTheDocument();
  });

  it('shows "vs" rather than a score before kick-off', () => {
    renderWithApp(<MatchDetailModal match={makeMatch({ status: 'upcoming', score: null })} onClose={() => {}} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Arsenal vs Chelsea');
    expect(tab('Pitch')).toBeInTheDocument();
  });

  it('switches tabs by click and with the arrow keys', async () => {
    renderWithApp(<MatchDetailModal match={makeMatch()} onClose={() => {}} />);
    // The popup focuses its close button just after opening; let that happen first.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Close dialog' })).toHaveFocus());

    await userEvent.click(tab('Analytics'));
    expect(screen.getByText('analytics tab')).toBeInTheDocument();

    tab('Analytics').focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(tab('Overview')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Overview')).toHaveFocus();

    await userEvent.keyboard('{ArrowLeft}');
    expect(tab('Analytics')).toHaveAttribute('aria-selected', 'true');
  });

  it('shows a loading state, then an error if the match fails to load', () => {
    useMatchSummary.mockReturnValue(summaryState({ isLoading: true }));
    const { rerender } = renderWithApp(<MatchDetailModal match={makeMatch()} onClose={() => {}} />);
    expect(screen.getByText('Loading…')).toBeInTheDocument();

    useMatchSummary.mockReturnValue(summaryState({ error: new Error('offline') }));
    rerender(<MatchDetailModal match={makeMatch({ id: '700002' })} onClose={() => {}} />);
    expect(screen.getByText(/Couldn't load this match/)).toBeInTheDocument();
  });

  it('closes with the close button and with Escape', async () => {
    const onClose = vi.fn();
    renderWithApp(<MatchDetailModal match={makeMatch()} onClose={onClose} />);

    await userEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('hands the teams to the tactics board and closes', async () => {
    const onClose = vi.fn();
    renderWithApp(<MatchDetailModal match={makeMatch()} onClose={onClose} />);

    await userEvent.click(screen.getByRole('button', { name: 'Open tactics board' }));

    const seed = useAppStore.getState().tacticsSeed;
    expect(seed).toMatchObject({ league: 'eng.1', eventId: '700001', home: { name: 'Arsenal' }, away: { name: 'Chelsea' } });
    expect(useAppStore.getState().activeTab).toBe('tactics');
    expect(onClose).toHaveBeenCalled();
  });
});
