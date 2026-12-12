import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithApp } from '../../test/render.jsx';
import ReplayPage from './ReplayPage.jsx';

const api = vi.hoisted(() => ({ fetchReplayMatches: vi.fn(), fetchReplayMeta: vi.fn(), fetchReplayFrames: vi.fn() }));
vi.mock('../../analyticsApi', async (importOriginal) => ({ ...(await importOriginal()), ...api }));
vi.mock('./Pitch3D.jsx', () => ({ default: ({ camera, onSelect }) => <button type="button" onClick={() => onSelect(10)}>3D from {camera}</button> }));

const home = { id: 1, name: 'Western United', short_name: 'Western United', acronym: 'WEU', jersey_color: '#239536', number_color: '#ffffff' };
const away = { id: 2, name: 'Adelaide United', short_name: 'Adelaide United', acronym: 'ADE', jersey_color: '#F0E9B2', number_color: '#000000' };
const META = {
  home_team: home, away_team: away, home_team_side: ['left_to_right', 'right_to_left'], pitch_length: 105, pitch_width: 68,
  fps: 10, total_duration_seconds: 5400, total_chunks: 90,
  periods: [{ period: 1, start_frame: 0, duration_seconds: 2700 }, { period: 2, start_frame: 30000, duration_seconds: 2700 }],
  players: [{ id: 10, name: 'N. Botić', number: 9, role: 'Center Forward', team_id: 1, goal: 1 }, { id: 20, name: 'S. Mauk', number: 6, team_id: 2 }],
  events: [{ type: 'goal', subtype: 'player_possession', frame: 31200, period: 2, player_id: 10, player_name: 'N. Botić', team_id: 1 }],
};

beforeEach(() => {
  api.fetchReplayMatches.mockResolvedValue([{ id: 5, date_time: '2025-05-09T09:35:00Z', home_team: home, away_team: away }]);
  api.fetchReplayMeta.mockResolvedValue(META);
  api.fetchReplayFrames.mockImplementation(async (id, n) => ({ frames: Array.from({ length: 600 }, (_, i) => ({ t: n * 60 + i / 10, period: n < 45 ? 1 : 2, ball: [0, 0, 0], players: [[10, 1, 1], [20, 30, 5]] })), shapes: [] }));
});

describe('Replay page', () => {
  it('jumps to a goal and shows the score and clock there', async () => {
    const user = userEvent.setup();
    renderWithApp(<ReplayPage />, { route: '/replay' });
    const goal = await screen.findByRole('button', { name: 'Watch the 48\' goal, N. Botić' });
    expect(screen.getByLabelText('Western United 0, Adelaide United 0')).toBeTruthy();
    await user.click(goal);
    expect(await screen.findByText('46:48')).toBeTruthy();
    for (let i = 0; i < 2; i += 1) await user.click(screen.getByRole('button', { name: 'Forward 10 seconds' }));
    expect(await screen.findByLabelText('Western United 1, Adelaide United 0')).toBeTruthy();
  });

  it('switches to 3D, and follows a player picked there', async () => {
    const user = userEvent.setup();
    renderWithApp(<ReplayPage />, { route: '/replay' });
    await user.click(await screen.findByRole('button', { name: '3D' }));
    await user.click(await screen.findByRole('button', { name: '3D from tv' }));
    const box = screen.getByRole('heading', { name: 'Player' }).closest('section');
    expect(within(box).getByText('N. Botić')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Follow N. Botić' }));
    expect(await screen.findByRole('button', { name: '3D from follow' })).toBeTruthy();
    await user.click(within(box).getByRole('button', { name: 'Stop following' }));
    expect(await screen.findByRole('button', { name: '3D from tv' })).toBeTruthy();
  });

  it('a match that fails to load can be tried again', async () => {
    api.fetchReplayMeta.mockRejectedValue(new Error('down'));
    renderWithApp(<ReplayPage />, { route: '/replay' });
    expect(await screen.findByRole('button', { name: 'Try again' }, { timeout: 4000 })).toBeTruthy();
  });
});
