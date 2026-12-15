import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithApp } from '../../test/render.jsx';
import { useTeamSquad } from '../../hooks/useTactics';
import MissingPlayers from './MissingPlayers.jsx';

vi.mock('../../hooks/useTactics', () => ({ useTeamSquad: vi.fn() }));

const squad = (prefix, extra = []) => [
  ...Array.from({ length: 11 }, (_, i) => ({ id: `${prefix}${i}`, name: `${prefix} ${i}`, stats: { apps: 15, subIns: 0, goals: 0, assists: 0 } })),
  ...extra,
];
const roster = (homeAway, prefix) => ({
  homeAway,
  roster: [
    ...Array.from({ length: 11 }, (_, i) => ({ starter: true, formationPlace: String(i + 1), position: { abbreviation: 'M' }, athlete: { id: `${prefix}${i}` } })),
    { starter: false, position: { abbreviation: 'SUB' }, athlete: { id: `${prefix}sub` } },
  ],
});
const YAMAL = { id: '9', name: 'Lamine Yamal', stats: { apps: 15, subIns: 0, goals: 12, assists: 11 } };
const ROSTERS = [roster('home', 'h'), roster('away', 'a')];

let squads;
beforeEach(() => {
  squads = { 1: squad('h'), 2: squad('a') };
  useTeamSquad.mockImplementation((slug, id, { enabled }) => ({ data: enabled ? squads[id] : undefined }));
});
const show = (rosters) => renderWithApp(
  <MissingPlayers rosters={rosters} leagueSlug="esp.1" home={{ id: '1', name: 'Málaga' }} away={{ id: '2', name: 'Barcelona' }} />,
);

describe('MissingPlayers', () => {
  it('shows nothing before the line-ups are out (ESPN sends teams without players)', () => {
    const { container } = show([{ homeAway: 'home' }, { homeAway: 'away' }]);
    expect(container).toBeEmptyDOMElement();
  });

  it('names the key player, their season and where they are', () => {
    squads[2] = squad('a', [YAMAL]);
    show(ROSTERS);
    expect(screen.getByText('Barcelona')).toBeInTheDocument();
    expect(screen.queryByText('Málaga')).not.toBeInTheDocument();
    expect(screen.getByRole('listitem')).toHaveTextContent('Lamine Yamal · 15 starts, 12 goals, 11 assists');
    expect(screen.getByText('Not in the squad')).toBeInTheDocument();
    expect(screen.getByText(/don’t take this into account/)).toBeInTheDocument();
  });

  it('says so when every key player starts', () => {
    show(ROSTERS);
    expect(screen.getByText(/both teams start all their key players/)).toBeInTheDocument();
  });

  it('does not say that when one squad could not be loaded', () => {
    squads[2] = undefined;
    const { container } = show(ROSTERS);
    expect(container).toBeEmptyDOMElement();
  });
});
