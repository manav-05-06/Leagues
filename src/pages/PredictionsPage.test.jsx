import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithApp } from '../test/render.jsx';
import PredictionsPage from './PredictionsPage.jsx';
import { useAppStore } from '../store.js';
import { espnDayKeyAt } from '../espn/dates.js';

vi.mock('../track.js', () => ({ trackFeature: vi.fn(), trackOpen: vi.fn() }));

const soon = (hours) => new Date(Date.now() + hours * 3600 * 1000).toISOString().slice(0, 16) + 'Z';

const match = (id, league, home, away, wp, pick, extra = {}) => ({
  event_id: id,
  league,
  kickoff: soon(Number(id)),
  home: { id: `${id}1`, name: home, short: home.slice(0, 3).toUpperCase(), logo: '' },
  away: { id: `${id}2`, name: away, short: away.slice(0, 3).toUpperCase(), logo: '' },
  win_probability: wp,
  pick,
  expected_goals: { home: 2.63, away: 0.65 },
  top_score: { score: '2-0', home: 2, away: 0, prob: 0.13 },
  over_25: 0.63,
  btts: 0.45,
  saved: false,
  reasoning: {
    verdict: `${home} are clear favourites: 77% to win.`,
    points: [`${home}'s attack is rated the 2nd-best in LaLiga, against ${away}'s defence, rated 14th of 20.`],
  },
  ...extra,
});

const WEEK = {
  matches: [
    match('2', 'esp.1', 'Real Madrid', 'Osasuna', { home: 0.7734, draw: 0.1475, away: 0.0791 }, 'home', { saved: true }),
    match('3', 'eng.1', 'Hull City', 'Tottenham Hotspur', { home: 0.36, draw: 0.3, away: 0.34 }, 'home'),
  ],
};
const ACCURACY = {
  'eng.1': { test_matches: 1000, hit_rate: 0.5, always_home_hit_rate: 0.42, calibration: [] },
  'esp.1': { test_matches: 1000, hit_rate: 0.52, always_home_hit_rate: 0.46, calibration: [] },
};
const RECORD = {
  since: '2026-12-15', scored: 2, correct: 1, home_correct: 1, awaiting_result: 5,
  recent: [{
    event_id: '9', league: 'esp.1', kickoff: '2026-12-15T20:00Z', home_name: 'Sevilla', away_name: 'Betis',
    win_probability: { home: 0.5, draw: 0.3, away: 0.2 }, pick: 'home', home_goals: 2, away_goals: 1, result: 'home', correct: true,
  }],
};

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function serve({ week = WEEK, record = { since: null }, weekStatus = 200 } = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const u = String(url);
    if (u.includes('/predict/week')) return weekStatus === 200 ? json(week) : json({ detail: 'down' }, weekStatus);
    if (u.includes('/models/accuracy')) return json(ACCURACY);
    if (u.includes('/models/track-record')) return json(record);
    return json({}, 404);
  });
}

describe('Weekly predictions page', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it('shows each match with its chances, the pick and the reasons', async () => {
    serve();
    renderWithApp(<PredictionsPage />, { route: '/predictions' });

    expect(await screen.findByText('Real Madrid are clear favourites: 77% to win.')).toBeInTheDocument();
    expect(screen.getByText(/Real Madrid's attack is rated the 2nd-best in LaLiga/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Real Madrid win 77%, draw 15%, Osasuna win 8%' })).toBeInTheDocument();
    expect(screen.getByText('In the track record')).toBeInTheDocument();
    const madrid = screen.getByRole('link', { name: /Real Madrid.*Osasuna/ });
    expect(madrid).toHaveAttribute('href', '/match/2/real-madrid-vs-osasuna');
    expect(screen.getByText(/2 matches · 1 clear favourite · 1 too close to call/)).toBeInTheDocument();
  });

  it('shows the tested accuracy and says the real record starts this week', async () => {
    serve();
    renderWithApp(<PredictionsPage />, { route: '/predictions' });
    expect(await screen.findByText('51%')).toBeInTheDocument();
    expect(screen.getByText(/test on 2,000 past matches/)).toBeInTheDocument();
    expect(screen.getByText('44%')).toBeInTheDocument();
    expect(screen.getByText('Tracking from this week')).toBeInTheDocument();
  });

  it('shows the real record and latest results once predictions are scored', async () => {
    serve({ record: RECORD });
    renderWithApp(<PredictionsPage />, { route: '/predictions' });
    expect(await screen.findByText(/Right result in our real predictions: 1 of 2/)).toBeInTheDocument();
    const recent = screen.getByText(/We said Sevilla win/).closest('li');
    expect(within(recent).getByText('✓ Right')).toBeInTheDocument();
  });

  it('leads with the week’s biggest match, whatever league is chosen', async () => {
    serve({ week: { matches: [...WEEK.matches, match('4', 'ita.1', 'Lecce', 'Genoa', { home: 0.4, draw: 0.3, away: 0.3 }, 'home')] } });
    renderWithApp(<PredictionsPage />, { route: '/predictions' });
    const lead = (await screen.findByText('Match of the week')).closest('article');
    expect(within(lead).getByRole('link', { name: /Real Madrid.*Osasuna/ })).toBeInTheDocument();
    // Not repeated in its day's list.
    expect(screen.getAllByText('Real Madrid are clear favourites: 77% to win.')).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: /Premier League/ }));
    expect(screen.queryByText(/Lecce's attack/)).not.toBeInTheDocument();
    expect(screen.getByText(/Hull City's attack/)).toBeInTheDocument();
    expect(screen.getByText('Match of the week')).toBeInTheDocument();
  });

  it('Beat the model: pick, change and take back a result', async () => {
    useAppStore.setState({ picks: {} });
    serve();
    renderWithApp(<PredictionsPage />, { route: '/predictions' });
    expect(screen.getByText(/You get a point for each one/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Start picking' })).toBeInTheDocument();
    const group = within((await screen.findAllByRole('group', { name: /Your pick/ }))[0]);
    await userEvent.click(group.getByRole('button', { name: 'Draw' }));
    expect(group.getByRole('button', { name: 'Draw' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/against the model/)).toBeInTheDocument();
    expect(screen.getByText(/1 pick waiting for a result/)).toBeInTheDocument();
    await userEvent.click(group.getByRole('button', { name: 'Real Madrid win' }));
    expect(screen.getByText(/same as the model/)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('matchday-storage')).state.picks['2'].pick).toBe('home');
    await userEvent.click(group.getByRole('button', { name: 'Real Madrid win' }));
    expect(useAppStore.getState().picks).toEqual({});
  });

  it('Beat the model: scores finished matches from the day’s results', async () => {
    const kickoff = soon(-3);
    useAppStore.setState({ picks: { 77: { pick: 'draw', model: 'home', chance: 0.5, league: 'eng.1', kickoff, home: 'Everton', away: 'Fulham' } } });
    const fetchSpy = serve();
    const others = fetchSpy.getMockImplementation();
    fetchSpy.mockImplementation(async (url) => {
      if (!String(url).includes('/api/scores/day')) return others(url);
      const body = { matches: [{ id: '77', status: 'finished', score: { home: '1', away: '1' }, homeTeam: {}, awayTeam: {} }], failedLeagues: [] };
      return new Response(JSON.stringify(body), { headers: { 'X-Matchday-Cache': 'day', 'Content-Type': 'application/json' } });
    });
    renderWithApp(<PredictionsPage />, { route: '/predictions' });
    expect(await screen.findByText(/You’re 1 ahead after 1 match\./)).toBeInTheDocument();
    expect(fetchSpy.mock.calls.filter(([u]) => String(u).includes('/api/scores/day')).map(([u]) => String(u))).toEqual([`/api/scores/day?date=${espnDayKeyAt(kickoff)}`]);
    expect(screen.getByText('You 1, model 0')).toBeInTheDocument();
    expect(screen.getByText('1–1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share your score' })).toBeInTheDocument();
    useAppStore.setState({ picks: {} });
  });

  it('offers to try again when the predictions cannot load', async () => {
    serve({ weekStatus: 503 });
    renderWithApp(<PredictionsPage />, { route: '/predictions' });
    expect(await screen.findByRole('button', { name: 'Try again' }, { timeout: 4000 })).toBeInTheDocument();
  });

  it('draws each match in the two kits’ colours, and keeps the old ones when a kit is unknown', async () => {
    const kits = match('2', 'ger.1', 'Bayern Munich', 'Werder Bremen', { home: 0.79, draw: 0.13, away: 0.08 }, 'home');
    Object.assign(kits.home, { color: 'dc052d', alt_color: 'ffffff' });
    Object.assign(kits.away, { color: '03915c', alt_color: 'ffffff' });
    serve({ week: { matches: [kits, WEEK.matches[1]] } });
    renderWithApp(<PredictionsPage />);
    const parts = async (name) => [...(await screen.findByRole('img', { name })).children].map((el) => el.style.background);
    expect(await parts(/Bayern Munich win 79%/)).toEqual(['#dc052d', '', '#03915c']); // the draw is striped in CSS
    expect(await parts(/Hull City win/)).toEqual(['#338ced', '', '#e76624']);
  });
});
