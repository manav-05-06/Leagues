import { beforeEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithApp } from '../../test/render.jsx';
import GoalFrame from './GoalFrame.jsx';
import ShotMap from './ShotMap.jsx';

// No WebGL in the test browser: stand in for the 3D scene.
vi.mock('./Shots3D.jsx', () => ({
  default: ({ shots, mode, activeId, onSelect }) => (
    <button type="button" onClick={() => onSelect(shots[1])}>{`3D ${mode}: ${shots.length} shots, chosen ${activeId}`}</button>
  ),
}));

const shot = (id, outcome, more) => ({
  id, outcome, team_id: '1', team_name: 'Villarreal', player_name: `Player ${id}`, minute: 10, x: 90, y: 50, end_x: 99, end_y: 50, goal_y: 50, xg: 0.1, distance: 11, ...more,
});
const SHOTS = [shot('a', 'goal'), shot('b', 'saved'), shot('c', 'blocked'), shot('d', 'off_target', { xg: 0.9, team_id: '2' })];
const MATCH = { home: { id: '1', name: 'Villarreal' }, away: { id: '2', name: 'Rayo Vallecano' } };

beforeEach(() => localStorage.clear());

describe('shot cards', () => {
  it('counts only goals and saves as on target', () => {
    renderWithApp(<GoalFrame shots={SHOTS} match={MATCH} />);
    expect(screen.getByRole('button', { name: 'Both teams (2)' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Player c/ })).not.toBeInTheDocument();
  });

  it('says Missed, not off_target', () => {
    renderWithApp(<ShotMap shots={SHOTS} match={MATCH} />);
    fireEvent.click(screen.getByRole('button', { name: /Player d, minute 10, Missed/ }));
    expect(screen.getByText(/Player d \(Villarreal\) · Missed/)).toBeInTheDocument();
  });

  it('switches to 3D, picks shots there, and remembers the choice', async () => {
    const { unmount } = renderWithApp(<GoalFrame shots={SHOTS} match={MATCH} />);
    fireEvent.click(screen.getByRole('button', { name: '3D' }));
    fireEvent.click(await screen.findByRole('button', { name: '3D goal: 2 shots, chosen a' }));
    expect(screen.getByText(/Player b .* · Saved/)).toBeInTheDocument();
    unmount();
    renderWithApp(<GoalFrame shots={SHOTS} match={MATCH} />);
    expect(await screen.findByRole('button', { name: /^3D goal/ })).toBeInTheDocument();
  });
});
