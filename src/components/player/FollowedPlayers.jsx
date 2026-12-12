import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { useAppStore } from '../../store.js';
import { paths } from '../../routes.js';
import PlayerPhoto from '../PlayerPhoto';

/** The players followed on this device, for the Saved page. Nothing when there are none. */
export default function FollowedPlayers() {
  const players = useAppStore((s) => s.followedPlayers);
  const toggle = useAppStore((s) => s.toggleFollowPlayer);
  if (!players.length) return null;
  return (
    <section className="page-section" aria-labelledby="fp-h">
      <h2 id="fp-h" className="page-section-h">
        Players you follow
        <span className="page-section-count tabular-nums">{players.length}</span>
      </h2>
      <ul className="fp-list">
        {players.map((p) => (
          <li key={p.id}>
            <Link to={paths.player(p)} className="fp-player">
              <PlayerPhoto name={p.name} size={40} className="fp-photo" />
              <span className="fp-id">
                <span className="fp-name">{p.name}</span>
                <span className="fp-meta">{[p.pos, p.retired ? 'Retired' : p.team].filter(Boolean).join(' · ')}</span>
              </span>
            </Link>
            <button type="button" className="alerts-unfollow" onClick={() => toggle(p)} aria-label={`Unfollow ${p.name}`}>
              <X size={14} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
