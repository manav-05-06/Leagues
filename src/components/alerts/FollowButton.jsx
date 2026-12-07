import { Bell, BellRing } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useAppStore } from '../../store.js';
import { notificationPermission } from '../../hooks/useMatchAlerts.jsx';

/**
 * Follow / Following toggle for a team. The first follow asks for browser
 * notifications (a click is the only time browsers allow the prompt).
 */
export default function FollowButton({ team, className = 'tp-btn' }) {
  const id = String(team?.id ?? '');
  const following = useAppStore((s) => s.followedTeams.some((t) => t.id === id));
  const toggle = useAppStore((s) => s.toggleFollowTeam);
  if (!id) return null;

  const onClick = async () => {
    toggle(team);
    if (following) {
      toast(`Unfollowed ${team.name}`, { id: `follow-${id}` });
      return;
    }
    let perm = notificationPermission();
    if (perm === 'default') {
      try { perm = await Notification.requestPermission(); } catch { /* old Safari: callback form only */ }
    }
    const tail = perm === 'granted'
      ? 'You’ll get alerts for kick-off, goals and full time, even with this tab in the background.'
      : 'You’ll see alerts while the site is open. Allow notifications on the Saved page to get them in the background.';
    toast(`Following ${team.name}. ${tail}`, { id: `follow-${id}`, duration: 6000 });
  };

  return (
    <button type="button" className={`${className} ${following ? 'is-following' : ''}`} aria-pressed={following} onClick={onClick}>
      {following ? <BellRing size={16} aria-hidden="true" /> : <Bell size={16} aria-hidden="true" />}
      {following ? 'Following' : 'Follow'}
    </button>
  );
}
