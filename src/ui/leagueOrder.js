import { ALL_LEAGUES } from '../constants/leagues.js';

export const DEFAULT_CHIP_IDS = [
  'eng.1',
  'esp.1',
  'uefa.champions',
  'ita.1',
  'ger.1',
  'fra.1',
  'ksa.1',
];

/**
 * Returns list of chips to display according to G5.3:
 * 1. All (/)
 * 2. Premier League (eng.1)
 * 3. La Liga (esp.1)
 * 4. Champions League (uefa.champions)
 * 5. Serie A (ita.1)
 * 6. Bundesliga (ger.1)
 * 7. Ligue 1 (fra.1)
 * 8. Saudi Pro League (ksa.1)
 * If selectedLeague is not in this list and not 'all', it is inserted right after "All".
 */
export function getVisibleChips(selectedLeague = 'all') {
  const allChip = ALL_LEAGUES.find((l) => l.id === 'all') || {
    id: 'all',
    name: 'All',
    icon: '⚽',
  };

  const defaultChips = DEFAULT_CHIP_IDS.map((id) =>
    ALL_LEAGUES.find((l) => l.id === id)
  ).filter(Boolean);

  if (
    selectedLeague &&
    selectedLeague !== 'all' &&
    !DEFAULT_CHIP_IDS.includes(selectedLeague)
  ) {
    const activeLeague = ALL_LEAGUES.find((l) => l.id === selectedLeague) || {
      id: selectedLeague,
      name: selectedLeague,
    };
    return [allChip, activeLeague, ...defaultChips];
  }

  return [allChip, ...defaultChips];
}
