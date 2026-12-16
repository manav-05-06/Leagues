import { resolveTeamColors } from '../utils/teamColors.js';

// When a team's colours aren't known (checked for colour-blind contrast on the dark background).
export const COLORS = { home: '#338ced', away: '#e76624' };

/** Both teams' kit colours, kept visible and apart from each other. The draw is striped (CSS), so it never looks like a kit. */
export function kitColors({ home, away }) {
  if (!home.color || !away.color) return COLORS;
  const kits = resolveTeamColors(home, away);
  return { home: kits.home, away: kits.away };
}
