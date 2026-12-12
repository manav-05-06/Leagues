import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import { renderWithApp } from '../test/render.jsx';
import { useAppStore } from '../store.js';
import { PlayerCard } from './PlayerProfileModal.jsx';
import ComparePage from '../pages/ComparePage.jsx';
import { playerCard } from '../ui/playerCard.js';

const api = vi.hoisted(() => ({
  fetchPlayerSeasonLog: vi.fn(),
  fetchPlayerRecords: vi.fn(),
  fetchWikiCareer: vi.fn(async () => null),
  fetchPlayerCareerPath: vi.fn(async () => null),
  fetchFullPlayerProfile: vi.fn(),
  fetchPlayerPhoto: vi.fn(async () => ''),
  fetchPhotoCredit: vi.fn(async () => null),
  fetchTeamInfo: vi.fn(async ({ teamId }) => ({ id: teamId, name: teamId === '1' ? 'Real Madrid' : 'France', logo: '' })),
}));
vi.mock('../api.js', async (importOriginal) => ({ ...(await importOriginal()), ...api }));

const entry = (slug, year, id) => ({ slug, year, teamId: slug.startsWith('fifa.') ? '478' : '1', url: `https://core/${slug}/${year}/${id}` });
const nums = (o) => ({
  apps: null, starts: null, subIns: null, goals: null, assists: null, shots: null, onTarget: null, chances: null,
  yellow: null, red: null, saves: null, conceded: null, cleanSheets: null, penaltiesSaved: null, floor: [], ...o,
});

// Zidane: retired, two Real Madrid seasons and two World Cups.
const ZIDANE = { id: 11066, displayName: 'Zinedine Zidane', firstName: 'Zinedine', lastName: 'Zidane', active: false, position: { displayName: 'Midfielder', abbreviation: 'M' } };
const zidaneLog = [entry('fifa.world', '2006', 11066), entry('esp.1', '2005', 11066), entry('uefa.champions', '2005', 11066), entry('esp.1', '2004', 11066), entry('fifa.world', '1998', 11066)];

// Saka: active, two seasons.
const SAKA = { id: 280555, displayName: 'Bukayo Saka', firstName: 'Bukayo', lastName: 'Saka', active: true, position: { displayName: 'Forward', abbreviation: 'F' }, team: { id: 1, displayName: 'Arsenal' } };
const sakaLog = [entry('eng.1', '2025', 280555), entry('uefa.champions', '2025', 280555), entry('eng.1', '2024', 280555)];

// Every competition: 5 apps, 2 goals, 1 assist, except 15, 8 and 6 in the Premier League.
function records(entries) {
  return {
    records: entries.map((e) => ({
      ...e,
      name: { 'eng.1': 'Premier League', 'esp.1': 'LaLiga', 'uefa.champions': 'Champions League', 'fifa.world': 'World Cup' }[e.slug],
      numbers: nums(e.slug === 'eng.1' ? { apps: 15, goals: 8, assists: 6, shots: 40, onTarget: 18, yellow: 1, red: 0 } : { apps: 5, goals: 2, assists: 1, shots: 10, onTarget: 5, yellow: 0, red: 0 }),
    })),
    failed: 0,
  };
}

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true);
  Object.values(api).forEach((f) => f.mockClear());
  api.fetchPlayerSeasonLog.mockImplementation(async (id) => (String(id) === '11066' ? zidaneLog : String(id) === '280555' ? sakaLog : []));
  api.fetchPlayerRecords.mockImplementation(async (id, entries) => records(entries));
  api.fetchFullPlayerProfile.mockImplementation(async (id) => ({ profile: String(id) === '11066' ? ZIDANE : SAKA, seasonStats: null }));
});


describe('Player card numbers', () => {
  it('opens a retired player on all time, by team, and still shows his seasons', async () => {
    const user = userEvent.setup();
    renderWithApp(<PlayerCard card={playerCard(ZIDANE)} season="2026" />);
    expect(screen.getByText('Retired')).toBeTruthy();
    const box = await screen.findByRole('region', { name: 'All time' });
    expect(await within(box).findByText('Goals a game')).toBeTruthy();
    expect(api.fetchPlayerRecords).toHaveBeenCalledWith(11066 + '', zidaneLog);
    const teams = within(box).getByRole('table', { name: 'By team' });
    const [, club, country] = within(teams).getAllByRole('row');
    expect(await within(club).findByText('Real Madrid')).toBeTruthy();
    expect(within(club).getAllByRole('cell').map((c) => c.textContent)).toEqual(['2004–2006', '15', '6', '3']);
    expect(await within(country).findByText('France')).toBeTruthy();
    expect(within(country).getAllByRole('cell').map((c) => c.textContent)).toEqual(['1998–2006', '10', '4', '2']);
    expect(within(box).getByText(/ESPN is missing older matches/)).toBeTruthy();

    // He has no 2026 season: the season view opens on his last, club matches only.
    await user.click(within(box).getByRole('button', { name: 'Season' }));
    const season = await screen.findByRole('region', { name: '2005–06 season' });
    const select = within(season).getByRole('combobox', { name: 'Season' });
    expect([...select.options].map((o) => o.textContent)).toEqual(['2005–06', '2004–05']);
    const table = await screen.findByRole('table', { name: 'By competition' });
    expect(within(table).getByRole('rowheader', { name: 'LaLiga' })).toBeTruthy();
    expect(within(table).queryByRole('rowheader', { name: 'World Cup' })).toBeNull();
    expect(within(season).getByText(/National-team matches are under All time/)).toBeTruthy();

    await user.selectOptions(select, '2004');
    expect(await screen.findByRole('region', { name: '2004–05 season' })).toBeTruthy();
  });

  it('lists every season and tournament on request, and opens a season from the list', async () => {
    const user = userEvent.setup();
    renderWithApp(<PlayerCard card={playerCard(ZIDANE)} season="2026" />);
    const box = await screen.findByRole('region', { name: 'All time' });
    await user.click(await within(box).findByRole('button', { name: 'Season by season (2 seasons)' }));
    const table = within(box).getByRole('table', { name: 'Season by season' });
    const rows = within(table).getAllByRole('row');
    // header, 2005-06, 2004-05, total
    expect(rows).toHaveLength(4);
    expect(await within(rows[1]).findByText('Real Madrid')).toBeTruthy();
    expect(within(rows[3]).getAllByRole('cell').map((c) => c.textContent)).toEqual(['15', '6', '3']);

    await user.click(within(box).getByRole('button', { name: 'National team, by tournament' }));
    const national = within(box).getByRole('table', { name: 'National team, by tournament' });
    expect(within(national).getAllByRole('rowheader').map((c) => c.textContent)).toEqual(['World Cup 2006', 'World Cup 1998', 'Total']);

    await user.click(within(table).getByRole('button', { name: 'Open 2004–05 season' }));
    expect(await screen.findByRole('region', { name: '2004–05 season' })).toBeTruthy();
  });

  it('opens an active player on the season being browsed, with each competition', async () => {
    renderWithApp(<PlayerCard card={playerCard(SAKA)} season="2025" />);
    const box = await screen.findByRole('region', { name: '2025–26 season' });
    expect(await within(box).findByText('20')).toBeTruthy(); // 15 + 5 apps
    const table = within(box).getByRole('table', { name: 'By competition' });
    expect(within(table).getByRole('rowheader', { name: 'Premier League' })).toBeTruthy();
    expect(within(table).getByRole('rowheader', { name: 'Champions League' })).toBeTruthy();
    expect(screen.queryByText('Retired')).toBeNull();
    // Still at the club: its years run to now.
    await userEvent.click(within(box).getByRole('button', { name: 'All time' }));
    expect(await screen.findByRole('cell', { name: '2024–now' })).toBeTruthy();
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
    await user.selectOptions(zSeason, '2004');
    expect(screen.getByTestId('search').textContent).toContain('as=2004');
    expect(await screen.findByRole('heading', { name: '2004–05 vs 2025–26' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'All time' }));
    expect(screen.getByTestId('search').textContent).toContain('view=career');
    expect(await screen.findByRole('heading', { name: 'All time' })).toBeTruthy();
    // Every record added up, club and country.
    const goals = (await screen.findByText('Goals')).closest('li');
    expect(within(goals).getByText('10')).toBeTruthy();
    expect(within(goals).getByText('18')).toBeTruthy();
    expect(screen.getByText('Assists')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: /season/ })).toBeNull();

    // Per game: counts over appearances.
    await user.click(screen.getByRole('button', { name: 'Per game' }));
    expect(screen.getByTestId('search').textContent).toContain('per=game');
    expect(await screen.findByText('Yellow cards a game')).toBeTruthy();

    // Swapping keeps each player's season with them.
    await user.click(screen.getByRole('button', { name: 'Swap players' }));
    const q = new URLSearchParams(screen.getByTestId('search').textContent);
    expect(q.get('a')).toBe('280555');
    expect(q.get('bs')).toBe('2004');
  });
});
