import { useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { toast } from 'react-hot-toast';
import { useAppStore } from '../store.js';
import { useLiveWindowMatches } from './useMatches.js';
import { matchAlerts, needsFastPoll } from '../ui/alerts.js';
import { liveScoresInterval, IDLE_SCORES_MS, LIVE_SCORES_MS } from '../espn/scoresPolling.js';
import { onServiceWorkerMessage, showSystemNotification } from '../pwa.js';
import { syncPush, watchPayload } from '../push.js';

const FIRED_KEY = 'matchday-alerts-fired';

function loadFired() {
  try { return new Set(JSON.parse(sessionStorage.getItem(FIRED_KEY) || '[]')); } catch { return new Set(); }
}
function saveFired(set) {
  try { sessionStorage.setItem(FIRED_KEY, JSON.stringify([...set].slice(-300))); } catch { /* private mode */ }
}

/** Browser notification permission: 'granted' | 'denied' | 'default' | 'unsupported'. */
export function notificationPermission() {
  return typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported';
}

/**
 * Watches today's scoreboard for followed teams and starred matches and sends
 * alerts: a toast while the page is in view, a system notification when the
 * tab is in the background (if allowed). Works while the site is open in a tab.
 */
export function useMatchAlerts() {
  const navigate = useNavigate();
  const { followedTeams, favorites, alertPrefs, pushEnabled } = useAppStore(useShallow((s) => ({
    followedTeams: s.followedTeams,
    favorites: s.favorites,
    alertPrefs: s.alertPrefs,
    pushEnabled: s.pushEnabled,
  })));

  // Phone notifications on: keep the server's watch list in step with follows,
  // stars and preferences (debounced), on start-up and when the browser
  // rotates the subscription.
  useEffect(() => {
    if (!pushEnabled) return undefined;
    const send = () => syncPush(watchPayload({ followedTeams, favorites, alertPrefs })).catch(() => {});
    const t = setTimeout(send, 1500);
    const off = onServiceWorkerMessage((msg) => { if (msg.type === 'push-resync') send(); });
    return () => { clearTimeout(t); off(); };
  }, [pushEnabled, followedTeams, favorites, alertPrefs]);
  const watch = useMemo(() => ({
    teamIds: new Set(followedTeams.map((t) => String(t.id))),
    matchIds: new Set(favorites.map(String)),
  }), [followedTeams, favorites]);
  const active = watch.teamIds.size > 0 || watch.matchIds.size > 0;

  // Yesterday's scoreboard too: matches that kicked off before midnight keep alerting.
  const { data } = useLiveWindowMatches({
    // Keep checking in a background tab, faster while a watched match is on.
    refetchIntervalInBackground: active,
    refetchInterval: (query) => {
      const list = query.state.data?.matches || [];
      if (active && needsFastPoll(list, watch)) return LIVE_SCORES_MS;
      if (list.some((m) => m.status === 'live')) return liveScoresInterval();
      return IDLE_SCORES_MS;
    },
  });

  // A notification click (from the service worker or the page) opens the match here.
  useEffect(() => {
    const open = (url) => { if (typeof url === 'string' && url.startsWith('/')) navigate(url); };
    const off = onServiceWorkerMessage((msg) => { if (msg.type === 'open-url') open(msg.url); });
    const onEvent = (e) => open(e.detail);
    window.addEventListener('matchday:open-url', onEvent);
    return () => { off(); window.removeEventListener('matchday:open-url', onEvent); };
  }, [navigate]);

  const prev = useRef(null);
  const fired = useRef(null);
  if (fired.current == null) fired.current = loadFired();

  useEffect(() => {
    const next = data?.matches;
    if (!next) return;
    if (active) {
      const alerts = matchAlerts({ prev: prev.current, next, watch, prefs: alertPrefs, fired: fired.current });
      alerts.forEach((a) => {
        fired.current.add(a.key);
        deliver(a, navigate, pushEnabled);
      });
      if (alerts.length) saveFired(fired.current);
    }
    prev.current = next;
  }, [data, active, watch, alertPrefs, navigate, pushEnabled]);
}

const ICON = { goals: '⚽', redCards: '🟥', kickoff: '▶', soon: '⏱', fullTime: '🏁' };

async function deliver(alert, navigate, pushEnabled) {
  const url = `/match/${alert.matchId}`;
  const open = () => navigate(url);
  const hidden = typeof document !== 'undefined' && document.visibilityState !== 'visible';
  // With phone notifications on, the server sends this one: don't show it twice.
  if (hidden && pushEnabled) return;
  if (hidden && notificationPermission() === 'granted') {
    // Through the service worker when installed (Android needs that), else the page API.
    if (await showSystemNotification(alert.title, { body: alert.body, tag: alert.key, url })) return;
  }
  toast((t) => (
    <button
      type="button"
      className="alert-toast"
      onClick={() => { toast.dismiss(t.id); open(); }}
    >
      <span className="alert-toast-title">{alert.title}</span>
      {alert.body && <span className="alert-toast-body">{alert.body}</span>}
      <span className="alert-toast-cta">Open match</span>
    </button>
  ), { icon: ICON[alert.kind], duration: alert.kind === 'goals' ? 8000 : 6000, id: alert.key });
}
