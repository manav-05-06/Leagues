import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

/** Renders inside a router and a fresh React Query client, like the real app (rerender keeps both). */
export function renderWithApp(ui, { route = '/' } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
    </QueryClientProvider>
  );
  return render(ui, { wrapper });
}

/** A list-shaped match, as the scoreboard hooks return it (see normalizeEvent in api.js). */
export function makeMatch(overrides = {}) {
  return {
    id: '700001',
    status: 'finished',
    kickoff: '2026-12-06T15:00:00Z',
    league: 'Premier League',
    leagueSlug: 'eng.1',
    score: { home: '2', away: '1' },
    homeTeam: { id: '359', name: 'Arsenal', abbr: 'ARS' },
    awayTeam: { id: '363', name: 'Chelsea', abbr: 'CHE' },
    ...overrides,
  };
}
