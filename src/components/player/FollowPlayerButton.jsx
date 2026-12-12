import { UserCheck, UserPlus } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useAppStore } from '../../store.js';

/**
 * Follow / Following toggle for a player. Followed players are kept on the
 * device and listed on the Saved page.
 * @param player { id, name, team, teamLogo, pos, retired, leagueSlug } (ui/playerSearch.js recentEntry)
 */
export default function FollowPlayerButton({ player, className = '' }) {
  const id = String(player?.id ?? '');
  const following = useAppStore((s) => s.followedPlayers.some((p) => p.id === id));
  const toggle = useAppStore((s) => s.toggleFollowPlayer);
  if (!id) return null;

  const onClick = () => {
    toggle(player);
    toast(following ? `Unfollowed ${player.name}` : `Following ${player.name}. You’ll find them on the Saved page.`, { id: `follow-player-${id}` });
  };

  return (
    <button type="button" className={`${className} ${following ? 'is-following' : ''}`} aria-pressed={following} onClick={onClick}>
      {following ? <UserCheck size={16} aria-hidden="true" /> : <UserPlus size={16} aria-hidden="true" />}
      {following ? 'Following' : 'Follow'}
    </button>
  );
}
