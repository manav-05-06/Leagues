import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BellOff, BellRing, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '../../store.js';
import { notificationPermission } from '../../hooks/useMatchAlerts.jsx';
import { ALERT_KINDS } from '../../ui/alerts.js';
import { paths } from '../../routes.js';

const PERMISSION_TEXT = {
  granted: 'Notifications are on. Alerts also arrive when this tab is in the background.',
  default: 'Allow notifications to get alerts when this tab is in the background.',
  denied: 'Notifications are blocked in your browser settings. Alerts still show while the page is open.',
  unsupported: 'This browser can’t show notifications. Alerts still show while the page is open.',
};

/** Alert settings: browser permission, which alerts, and followed teams. */
export default function AlertsPanel() {
  const { followedTeams, favorites, alertPrefs, setAlertPref, toggleFollowTeam } = useAppStore(useShallow((s) => ({
    followedTeams: s.followedTeams,
    favorites: s.favorites,
    alertPrefs: s.alertPrefs,
    setAlertPref: s.setAlertPref,
    toggleFollowTeam: s.toggleFollowTeam,
  })));
  const [perm, setPerm] = useState(notificationPermission);

  const ask = async () => {
    try { setPerm(await Notification.requestPermission()); } catch { setPerm(notificationPermission()); }
  };

  return (
    <section className="alerts-panel" aria-labelledby="alerts-h">
      <h2 id="alerts-h" className="alerts-h">
        {perm === 'granted' ? <BellRing size={18} aria-hidden="true" /> : <BellOff size={18} aria-hidden="true" />}
        Match alerts
      </h2>
      <p className="alerts-note">
        For teams you follow and the {favorites.length === 1 ? 'match' : 'matches'} you star
        {favorites.length ? ` (${favorites.length})` : ''}. Alerts work while Matchday Arena is open in a tab.
      </p>

      <div className={`alerts-perm is-${perm}`}>
        <p>{PERMISSION_TEXT[perm]}</p>
        {perm === 'default' && <button type="button" className="alerts-btn" onClick={ask}>Allow notifications</button>}
      </div>

      <fieldset className="alerts-kinds">
        <legend>Tell me about</legend>
        {ALERT_KINDS.map((k) => (
          <label key={k.key} className="alerts-switch">
            <input type="checkbox" checked={Boolean(alertPrefs[k.key])} onChange={(e) => setAlertPref(k.key, e.target.checked)} />
            <span className="alerts-switch-ui" aria-hidden="true" />
            <span className="alerts-switch-text">
              {k.label}
              {k.hint && <span className="alerts-hint">{k.hint}</span>}
            </span>
          </label>
        ))}
      </fieldset>

      <div className="alerts-teams">
        <h3 className="alerts-sub">Teams you follow</h3>
        {followedTeams.length ? (
          <ul>
            {followedTeams.map((t) => (
              <li key={t.id}>
                <Link to={paths.team({ id: t.id, name: t.name })} className="alerts-team">
                  {t.logo ? <img src={t.logo} alt="" width="24" height="24" loading="lazy" /> : <span className="alerts-team-blank" aria-hidden="true" />}
                  <span>{t.name}</span>
                </Link>
                <button type="button" className="alerts-unfollow" onClick={() => toggleFollowTeam(t)} aria-label={`Unfollow ${t.name}`}>
                  <X size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="alerts-note">None yet. Open a team and tap <strong>Follow</strong>.</p>
        )}
      </div>
    </section>
  );
}
