import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithApp } from '../test/render.jsx';
import PredictionsPage from './PredictionsPage.jsx';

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

  it('filters by league', async () => {
    serve();
    renderWithApp(<PredictionsPage />, { route: '/predictions' });
    await screen.findByText('Real Madrid are clear favourites: 77% to win.');

    await userEvent.click(screen.getByRole('button', { name: /Premier League/ }));
    expect(screen.queryByText('Real Madrid are clear favourites: 77% to win.')).not.toBeInTheDocument();
    expect(screen.getByText(/Hull City's attack/)).toBeInTheDocument();
  });

  it('offers to try again when the predictions cannot load', async () => {
    serve({ weekStatus: 503 });
    renderWithApp(<PredictionsPage />, { route: '/predictions' });
    expect(await screen.findByRole('button', { name: 'Try again' }, { timeout: 4000 })).toBeInTheDocument();
  });
});
