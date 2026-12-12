import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithApp } from '../../test/render.jsx';
import { useAppStore } from '../../store.js';
import { PlayerCard } from '../PlayerProfileModal.jsx';
import SavedPage from '../../pages/SavedPage.jsx';
import { playerCard } from '../../ui/playerCard.js';

const api = vi.hoisted(() => ({
  fetchPlayerSeasonLog: vi.fn(async () => []),
  fetchPlayerPhoto: vi.fn(async () => ''),
  fetchPhotoCredit: vi.fn(async () => null),
}));
vi.mock('../../api.js', async (importOriginal) => ({ ...(await importOriginal()), ...api }));

const SAKA = { id: 280555, displayName: 'Bukayo Saka', firstName: 'Bukayo', lastName: 'Saka', active: true, position: { displayName: 'Forward', abbreviation: 'F' }, team: { id: 359, displayName: 'Arsenal' } };

beforeEach(() => useAppStore.setState(useAppStore.getInitialState(), true));

describe('Following players', () => {
  it('follows from the player card, lists them on Saved, and unfollows from either', async () => {
    const user = userEvent.setup();
    const card = renderWithApp(<PlayerCard card={playerCard(SAKA)} leagueSlug="eng.1" />);
    await user.click(screen.getByRole('button', { name: 'Follow' }));
    expect(screen.getByRole('button', { name: 'Following' }).getAttribute('aria-pressed')).toBe('true');
    expect(useAppStore.getState().followedPlayers).toEqual([
      { id: '280555', name: 'Bukayo Saka', team: 'Arsenal', teamLogo: '', pos: 'FWD', retired: false, leagueSlug: 'eng.1' },
    ]);
    card.unmount();

    renderWithApp(<SavedPage />);
    const list = screen.getByRole('region', { name: /Players you follow/ });
    expect(within(list).getByRole('link', { name: /Bukayo Saka.*FWD · Arsenal/ }).getAttribute('href')).toBe('/player/280555/bukayo-saka');
    await user.click(within(list).getByRole('button', { name: 'Unfollow Bukayo Saka' }));
    expect(screen.queryByRole('region', { name: /Players you follow/ })).toBeNull();
    expect(useAppStore.getState().followedPlayers).toEqual([]);
  });

  it('takes a followed player’s new club from their card', () => {
    useAppStore.getState().toggleFollowPlayer({ id: '280555', name: 'Bukayo Saka', team: 'Old club' });
    renderWithApp(<PlayerCard card={playerCard(SAKA)} />);
    expect(useAppStore.getState().followedPlayers.map((p) => p.team)).toEqual(['Arsenal']);
  });
});
