import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import { renderWithApp } from '../test/render.jsx';
import { useAppStore } from '../store.js';
import { PlayerCard } from './PlayerProfileModal.jsx';
import ComparePage from '../pages/ComparePage.jsx';
import { playerCard } from '../ui/playerCard.js';

const api = vi.hoisted(() => ({
  fetchPlayerSeasonLog: vi.fn(),
  fetchPlayerSeasonNumbers: vi.fn(),
  fetchPlayerCareerNumbers: vi.fn(),
  fetchFullPlayerProfile: vi.fn(),
  fetchPlayerPhoto: vi.fn(async () => ''),
  fetchPhotoCredit: vi.fn(async () => null),
  fetchTeamInfo: vi.fn(async ({ teamId }) => ({ id: teamId, name: teamId === '1' ? 'Real Madrid' : 'France', logo: '' })),
}));
vi.mock('../api.js', async (importOriginal) => ({ ...(await importOriginal()), ...api }));

const entry = (slug, year, id) => ({ slug, year, teamId: slug.startsWith('fifa.') ? '478' : '1', url: `https://core/${slug}/${year}/${id}` });
const nums = (o) => ({
  apps: null, starts: null, subIns: null, goals: null, assists: null, shots: null, onTarget: null, chances: null,
  yellow: null, red: null, saves: null, conceded: null, cleanSheets: null, penaltiesSaved: null, ...o,
});

// Zidane: retired, records from the 1998 World Cup to the 2006 one.
const ZIDANE = { id: 11066, displayName: 'Zinedine Zidane', firstName: 'Zinedine', lastName: 'Zidane', active: false, position: { displayName: 'Midfielder', abbreviation: 'M' } };
const zidaneLog = [entry('fifa.world', '2006', 11066), entry('esp.1', '2005', 11066), entry('uefa.champions', '2005', 11066), entry('fifa.world', '1998', 11066)];
const zidaneCareer = nums({ apps: 151, starts: 140, goals: 37, yellow: 20, red: 4 });

// Saka: active, two seasons with two competitions each.
const SAKA = { id: 280555, displayName: 'Bukayo Saka', firstName: 'Bukayo', lastName: 'Saka', active: true, position: { displayName: 'Forward', abbreviation: 'F' }, team: { id: 359, displayName: 'Arsenal' } };
const sakaLog = [entry('eng.1', '2025', 280555), entry('uefa.champions', '2025', 280555), entry('eng.1', '2024', 280555)];

function seasonNumbers(entries) {
  const comps = entries.map((e) => ({
    ...e,
    name: { 'eng.1': 'Premier League', 'esp.1': 'LaLiga', 'uefa.champions': 'Champions League', 'fifa.world': 'World Cup' }[e.slug],
    numbers: nums(e.slug === 'eng.1' ? { apps: 15, goals: 8, assists: 6, shots: 40, onTarget: 18, yellow: 1, red: 0 } : { apps: 5, goals: 2, assists: 1, shots: 10, onTarget: 5, yellow: 0, red: 0 }),
  }));
  const total = nums({});
  for (const k of Object.keys(total)) {
    const vals = comps.map((c) => c.numbers[k]).filter((v) => v != null);
    total[k] = vals.length ? vals.reduce((a, b) => a + b, 0) : null;
  }
  return { competitions: comps, total, failed: 0 };
}

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true);
  Object.values(api).forEach((f) => f.mockClear());
  api.fetchPlayerSeasonLog.mockImplementation(async (id) => (String(id) === '11066' ? zidaneLog : String(id) === '280555' ? sakaLog : []));
  api.fetchPlayerSeasonNumbers.mockImplementation(async (entries) => seasonNumbers(entries));
  api.fetchPlayerCareerNumbers.mockImplementation(async (id) => (String(id) === '11066' ? zidaneCareer : nums({ apps: 250, goals: 70, yellow: 15, red: 0 })));
  api.fetchFullPlayerProfile.mockImplementation(async (id) => ({ profile: String(id) === '11066' ? ZIDANE : SAKA, seasonStats: null }));
});


describe('Player card numbers', () => {
  it('opens a retired player on all time, and still shows his seasons', async () => {
    const user = userEvent.setup();
    renderWithApp(<PlayerCard card={playerCard(ZIDANE)} season="2026" />);
    expect(screen.getByText('Retired')).toBeTruthy();
    const box = await screen.findByRole('region', { name: 'All time' });
    expect(await within(box).findByText('151')).toBeTruthy();
    expect(within(box).getByText('Goals a game')).toBeTruthy();
    expect(within(box).getByText(/1998–2006/)).toBeTruthy();
    expect(within(box).getByText(/no all-time assists or shots/)).toBeTruthy();

    // He has no 2026 season: the season view opens on his last, 2005-06 with the 2006 World Cup.
    await user.click(within(box).getByRole('button', { name: 'Season' }));
    const season = await screen.findByRole('region', { name: '2005–06 season' });
    const select = within(season).getByRole('combobox', { name: 'Season' });
    expect([...select.options].map((o) => o.textContent)).toEqual(['2005–06', '1998']);
    await waitFor(() => expect(api.fetchPlayerSeasonNumbers).toHaveBeenCalledWith(zidaneLog.slice(0, 3)));
    const table = await screen.findByRole('table', { name: 'By competition' });
    expect(within(table).getByRole('rowheader', { name: 'World Cup' })).toBeTruthy();

    await user.selectOptions(select, '1998');
    expect(await screen.findByRole('region', { name: '1998 season' })).toBeTruthy();
  });

  it('loads the season-by-season table on request, and opens a season from it', async () => {
    const user = userEvent.setup();
    renderWithApp(<PlayerCard card={playerCard(ZIDANE)} season="2026" />);
    const box = await screen.findByRole('region', { name: 'All time' });
    expect(api.fetchPlayerSeasonNumbers).not.toHaveBeenCalled();
    await user.click(await within(box).findByRole('button', { name: 'Season by season (2 seasons)' }));
    const table = await within(box).findByRole('table', { name: 'Season by season' });
    const rows = within(table).getAllByRole('row');
    // header, 2005-06, 1998, total
    expect(rows).toHaveLength(4);
    expect(within(rows[1]).getByText('Real Madrid')).toBeTruthy();
    expect(within(rows[2]).getByText('France')).toBeTruthy();
    expect(within(rows[3]).getAllByRole('cell').map((c) => c.textContent)).toEqual(['20', '8', '4']);

    await user.click(within(table).getByRole('button', { name: 'Open 1998 season' }));
    expect(await screen.findByRole('region', { name: '1998 season' })).toBeTruthy();
  });

  it('opens an active player on the season being browsed, with each competition', async () => {
    renderWithApp(<PlayerCard card={playerCard(SAKA)} season="2025" />);
    const box = await screen.findByRole('region', { name: '2025–26 season' });
    expect(await within(box).findByText('20')).toBeTruthy(); // 15 + 5 apps
    const table = within(box).getByRole('table', { name: 'By competition' });
    expect(within(table).getByRole('rowheader', { name: 'Premier League' })).toBeTruthy();
    expect(within(table).getByRole('rowheader', { name: 'Champions League' })).toBeTruthy();
    expect(screen.queryByText('Retired')).toBeNull();
  });

  it('falls back to the profile numbers when ESPN has no season log', async () => {
    api.fetchPlayerSeasonLog.mockResolvedValue([]);
    const card = playerCard({ ...SAKA, id: 1 }, { appearances: '9', goals: '3' }, '2025');
    renderWithApp(<PlayerCard card={card} season="2025" />);
    const box = await screen.findByRole('region', { name: '2025–26 season' });
    expect(await within(box).findByText('9')).toBeTruthy();
    expect(within(box).queryByRole('button', { name: 'All time' })).toBeNull();
  });
});

function Where() {
  const { search } = useLocation();
  return <output data-testid="search">{search}</output>;
}

describe('Compare page', () => {
  it('compares a retired player with an active one, by season or all time', async () => {
    const user = userEvent.setup();
    useAppStore.setState({ selectedSeason: '2025' });
    renderWithApp(<><ComparePage /><Where /></>, { route: '/players/compare?a=11066&b=280555' });

    // Season: Zidane's last (2005-06), and the season being browsed for Saka.
    expect(await screen.findByRole('heading', { name: '2005–06 vs 2025–26' })).toBeTruthy();
    const zSeason = screen.getByRole('combobox', { name: /Zidane.s season/ });
    expect(zSeason.value).toBe('2005');
    await user.selectOptions(zSeason, '1998');
    expect(screen.getByTestId('search').textContent).toContain('as=1998');
    expect(await screen.findByRole('heading', { name: '1998 vs 2025–26' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'All time' }));
    expect(screen.getByTestId('search').textContent).toContain('view=career');
    expect(await screen.findByRole('heading', { name: 'All time' })).toBeTruthy();
    const goals = (await screen.findByText('Goals')).closest('li');
    expect(within(goals).getByText('37')).toBeTruthy();
    expect(within(goals).getByText('70')).toBeTruthy();
    // No all-time assists from ESPN, so no assists row.
    expect(screen.queryByText('Assists')).toBeNull();
    expect(screen.queryByRole('combobox', { name: /season/ })).toBeNull();

    // Per game: counts over appearances.
    await user.click(screen.getByRole('button', { name: 'Per game' }));
    expect(screen.getByTestId('search').textContent).toContain('per=game');
    expect(await screen.findByText('Yellow cards a game')).toBeTruthy();

    // Swapping keeps each player's season with them.
    await user.click(screen.getByRole('button', { name: 'Swap players' }));
    const q = new URLSearchParams(screen.getByTestId('search').textContent);
    expect(q.get('a')).toBe('280555');
    expect(q.get('bs')).toBe('1998');
  });
});
