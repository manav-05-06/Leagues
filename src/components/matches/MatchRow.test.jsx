import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MatchRow from './MatchRow.jsx';

const match = (h, a, status = 'live') => ({
  id: 'm1', status, statusDetail: "61'", kickoff: new Date().toISOString(),
  homeTeam: { id: '1', name: 'Real Betis', shortName: 'Betis' },
  awayTeam: { id: '2', name: 'Como', shortName: 'Como' },
  score: { home: String(h), away: String(a) },
});
const row = (m) => <MemoryRouter><ul><MatchRow match={m} /></ul></MemoryRouter>;

describe('MatchRow goal flash', () => {
  it('does not flash on first sight', () => {
    const { container } = render(row(match(1, 0)));
    expect(container.querySelector('.goal-glow')).toBeNull();
    expect(container.querySelector('.score-pop')).toBeNull();
  });

  it('flashes the score and the scoring team when a goal goes in', () => {
    const { container, rerender } = render(row(match(0, 0)));
    rerender(row(match(0, 1)));
    expect(container.querySelector('.goal-glow')).not.toBeNull();
    expect(container.querySelector('.score-pop')).toHaveTextContent('0 – 1');
    expect(container.querySelector('.match-row-away')).toHaveClass('just-scored');
    expect(container.querySelector('.match-row-home')).not.toHaveClass('just-scored');
  });

  it('does not flash at full time', () => {
    const { container, rerender } = render(row(match(0, 1)));
    rerender(row(match(0, 1, 'finished')));
    expect(container.querySelector('.goal-glow')).toBeNull();
  });

  it('shows how the live score moves each team in the table', () => {
    const moves = new Map([['1', { rank: 3, prevRank: 5 }], ['2', { rank: 7, prevRank: 6 }]]);
    const { container } = render(<MemoryRouter><ul><MatchRow match={match(1, 0)} moves={moves} /></ul></MemoryRouter>);
    const home = container.querySelector('.match-row-home .table-move');
    const away = container.querySelector('.match-row-away .table-move');
    expect(home).toHaveTextContent('\u25B22');
    expect(home).toHaveAttribute('aria-label', 'up 2 from 5');
    expect(home).toHaveAttribute('title', 'As it stands: 3rd in the table (up 2 from 5)');
    expect(away).toHaveTextContent('\u25BC1');
  });
});
