import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithApp } from '../test/render.jsx';
import StatsPage from './StatsPage.jsx';

const DATA = {
  breakdown: {
    range: 30,
    sources: { google: 6, whatsapp: 3, shared: 1 },
    features: { 'share:match': 4, 'share:prediction': 1, 'install:shown': 10, 'install:accepted': 2, 'install:dismissed': 5, 'follow:team': 3, 'tab:analytics': 7 },
    top: { match: [{ id: '401', name: 'Arsenal v Chelsea', count: 12 }], team: [] },
    pushSubscribers: 5,
  },
  devicesAllTime: 1234,
  today: { day: '2026-12-14', active: 9, new: 4 },
  days: [
    { day: '2026-12-14', active: 9, new: 4 },
    { day: '2026-12-13', active: 12, new: 5 },
  ],
};

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('Site stats page', () => {
  let fetchSpy;
  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch');
  });

  it('asks for the key, sends it in a header, and shows the numbers', async () => {
    fetchSpy.mockImplementation(async () => json(DATA));
    const user = userEvent.setup();
    renderWithApp(<StatsPage />, { route: '/stats' });

    await user.type(screen.getByLabelText('Stats key'), 'my-secret');
    await user.click(screen.getByRole('button', { name: 'Show stats' }));

    expect(await screen.findByText('1,234')).toBeInTheDocument();
    const [url, opts] = fetchSpy.mock.calls[0];
    expect(url).toBe('/api/visits?days=90&range=30');
    expect(url).not.toContain('my-secret');
    expect(opts.headers.Authorization).toBe('Bearer my-secret');
    expect(localStorage.getItem('matchday-stats-key')).toBe('my-secret');

    const today = screen.getByRole('region', { name: 'All time and today' });
    expect(within(today).getByText('Active today').nextSibling).toHaveTextContent('9');
    // Last 30 days by default: 9 new devices over the two days.
    const range = screen.getByRole('region', { name: 'Last 30 days' });
    expect(within(range).getByText('New devices').nextSibling).toHaveTextContent('9');
    expect(within(range).getByText('Busiest day').nextSibling).toHaveTextContent('12');

    // Where visitors came from, biggest first, with shares of the total.
    const sources = screen.getByRole('region', { name: 'Where visitors came from' });
    const rows = within(sources).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Google6 · 60%');
    expect(rows[1]).toHaveTextContent('WhatsApp3 · 30%');
    // Most opened, linked to the page.
    const opened = screen.getByRole('region', { name: 'Most opened' });
    expect(within(opened).getByRole('link', { name: 'Arsenal v Chelsea' })).toHaveAttribute('href', '/match/401');
    expect(within(opened).getByText('None opened yet.')).toBeInTheDocument();
    // What visitors use.
    const use = screen.getByRole('region', { name: 'What visitors use' });
    expect(within(use).getByText('Share taps').nextSibling).toHaveTextContent('5');
    expect(within(use).getByText('Installs from the suggestion').nextSibling).toHaveTextContent('20%');
    expect(within(use).getByText('Phone alerts on').nextSibling).toHaveTextContent('5');

    // Another period asks the server for that period's breakdown.
    await user.click(screen.getByRole('button', { name: 'Last 7 days' }));
    expect(screen.getByRole('region', { name: 'Last 7 days' })).toBeInTheDocument();
    expect(fetchSpy.mock.calls.at(-1)[0]).toBe('/api/visits?days=90&range=7');
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('says so when the key is wrong, and forgets it on request', async () => {
    localStorage.setItem('matchday-stats-key', 'wrong');
    fetchSpy.mockResolvedValueOnce(json({ error: 'Add ?key=' }, 401));
    renderWithApp(<StatsPage />, { route: '/stats' });
    expect(await screen.findByRole('alert')).toHaveTextContent('That key didn’t work');
    expect(screen.getByLabelText('Stats key')).toBeInTheDocument();
  });

  it('a saved key opens the numbers straight away; "Forget key" removes it', async () => {
    localStorage.setItem('matchday-stats-key', 'kept');
    fetchSpy.mockImplementation(async () => json(DATA));
    const user = userEvent.setup();
    renderWithApp(<StatsPage />, { route: '/stats' });
    await screen.findByText('1,234');
    await user.click(screen.getByRole('button', { name: 'Forget key' }));
    expect(localStorage.getItem('matchday-stats-key')).toBeNull();
    expect(screen.getByLabelText('Stats key')).toBeInTheDocument();
  });

  it('explains when counting is unavailable', async () => {
    localStorage.setItem('matchday-stats-key', 'kept');
    fetchSpy.mockResolvedValue(json({ error: 'Counting is not available' }, 503));
    renderWithApp(<StatsPage />, { route: '/stats' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Upstash Redis');
  });
});
