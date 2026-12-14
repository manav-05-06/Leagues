import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellOff, BellRing, Smartphone, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '../../store.js';
import { notificationPermission } from '../../hooks/useMatchAlerts.jsx';
import { ALERT_KINDS } from '../../ui/alerts.js';
import { paths } from '../../routes.js';
import { darkCrest } from '../../ui/crest.js';
import { isPushSupported, pushNeedsInstall, enablePush, disablePush, watchPayload, sendTestPush, preloadPushKey } from '../../push.js';
import InstallSteps from '../InstallSteps.jsx';

const PERMISSION_TEXT = {
  granted: 'Notifications are on. Alerts also arrive when this tab is in the background.',
  default: 'Allow notifications to get alerts when this tab is in the background.',
  denied: 'Notifications are blocked in your browser settings. Alerts still show while the page is open.',
  unsupported: 'This browser can’t show notifications. Alerts still show while the page is open.',
};

const PUSH_ERROR = {
  denied: 'Notifications are blocked. Allow them for this site in your phone’s settings, then try again.',
  install: 'Add the app to your Home Screen first, then open it from there.',
  'no-worker': 'Open the installed app (or reload this page) and try again.',
  unsupported: 'This browser can’t receive notifications while the app is closed.',
  'not-configured': 'Phone notifications aren’t set up on the server yet (missing push keys). Nothing to fix on your phone.',
  server: 'Couldn’t turn on notifications right now. Please try again in a minute.',
};

const TEST_TEXT = {
  sending: { text: 'Sending…' },
  sent: { text: 'Sent. It should appear in a few seconds.' },
  'sent-delayed': { text: 'Sending in 10 seconds: close or leave the app now and watch your notification panel.' },
  'arrived-delayed': { text: 'Sent. Check your notification panel.' },
  wait: { text: 'Please wait a few seconds before sending another test.', error: true },
  expired: { text: 'This device’s subscription expired. Turn phone notifications on again.', error: true },
  'not-subscribed': { text: 'This device isn’t subscribed any more. Turn phone notifications on again.', error: true },
  server: { text: 'Couldn’t send the test right now. Please try again in a minute.', error: true },
  refused: { text: 'The phone’s push service refused it, so this device was signed out. Tap “Turn on phone notifications” again.', error: true },
};

/** Alert settings: browser permission, which alerts, and followed teams. */
export default function AlertsPanel() {
  const { followedTeams, favorites, alertPrefs, setAlertPref, toggleFollowTeam, pushEnabled, setPushEnabled } = useAppStore(useShallow((s) => ({
    followedTeams: s.followedTeams,
    favorites: s.favorites,
    alertPrefs: s.alertPrefs,
    setAlertPref: s.setAlertPref,
    toggleFollowTeam: s.toggleFollowTeam,
    pushEnabled: s.pushEnabled,
    setPushEnabled: s.setPushEnabled,
  })));
  const [perm, setPerm] = useState(notificationPermission);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState(null);
  const [showSteps, setShowSteps] = useState(false);
  const needsInstall = pushNeedsInstall();

  // Fetch the push key ahead of the tap, so iOS sees subscribe() close to the gesture.
  useEffect(() => {
    if (!pushEnabled && !needsInstall && isPushSupported()) preloadPushKey();
  }, [pushEnabled, needsInstall]);

  const turnPushOn = async () => {
    setPushBusy(true);
    setPushError(null);
    setTestState(null);
    const result = await enablePush(watchPayload({ followedTeams, favorites, alertPrefs }));
    setPerm(notificationPermission());
    if (result.ok) setPushEnabled(true);
    else setPushError(result.reason);
    setPushBusy(false);
  };
  const [testState, setTestState] = useState(null); // null | 'sending' | 'sent' | 'sent-delayed' | reason
  const [testDetail, setTestDetail] = useState('');
  const sendTest = async (delaySeconds) => {
    setTestState(delaySeconds ? 'sent-delayed' : 'sending');
    const result = await sendTestPush(delaySeconds);
    setTestDetail(result.detail || '');
    if (result.ok) setTestState(delaySeconds ? 'arrived-delayed' : 'sent');
    else if (result.reason === 'refused') {
      // A fresh subscription usually fixes it (e.g. one made with old server keys).
      await disablePush();
      setTestState('refused');
      setPushEnabled(false);
    } else {
      setTestState(result.reason);
      // The server no longer knows this device: show the "Turn on" button again.
      if (result.reason === 'expired' || result.reason === 'not-subscribed') setPushEnabled(false);
    }
  };

  const turnPushOff = async () => {
    setPushBusy(true);
    await disablePush();
    setTestState(null);
    setPushEnabled(false);
    setPushBusy(false);
  };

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
        {favorites.length ? ` (${favorites.length})` : ''}.
        {pushEnabled ? ' Phone notifications are on, so alerts arrive even when the app is closed.' : ' Alerts work while Matchday Arena is open, or turn on phone notifications below.'}
      </p>

      <div className={`alerts-push ${pushEnabled ? 'is-on' : ''}`}>
        <h3 className="alerts-sub"><Smartphone size={16} aria-hidden="true" /> Phone notifications</h3>
        {/* iPhone/iPad in a browser tab: iOS hides the push APIs until the app is installed, so check this first. */}
        {needsInstall ? (
          <>
            <p>On iPhone and iPad, notifications work only from the Home Screen app (iOS 16.4 or later): add Matchday Arena to your Home Screen, open it from there, then turn this on.</p>
            <button type="button" className="alerts-btn" onClick={() => setShowSteps(true)}>Show me how</button>
            <InstallSteps isOpen={showSteps} onClose={() => setShowSteps(false)} />
          </>
        ) : !isPushSupported() ? (
          <p>This browser can’t receive notifications while the app is closed.</p>
        ) : pushEnabled ? (
          <>
            <p>On for this device. Goals, kick-offs and results for your teams arrive in your notification panel, even when the app is closed.</p>
            <div className="alerts-push-actions">
              <button type="button" className="alerts-btn" onClick={() => sendTest(0)} disabled={testState === 'sending' || testState === 'sent-delayed'}>
                Send test notification
              </button>
              <button type="button" className="alerts-btn alerts-btn-quiet" onClick={() => sendTest(10)} disabled={testState === 'sending' || testState === 'sent-delayed'}>
                Test in 10 s (then close the app)
              </button>
              <button type="button" className="alerts-btn alerts-btn-quiet" onClick={turnPushOff} disabled={pushBusy}>Turn off</button>
            </div>
            {testState && <p className={`alerts-push-test ${TEST_TEXT[testState]?.error ? 'alerts-push-error' : ''}`} role="status">{TEST_TEXT[testState]?.text || TEST_TEXT.server.text}</p>}
          </>
        ) : (
          <>
            {/* A failed test turns push off (subscription gone): still say why. */}
            {TEST_TEXT[testState]?.error && (
              <p className="alerts-push-error" role="alert">
                {TEST_TEXT[testState].text}
                {testDetail && <> (<span className="alerts-push-detail">{testDetail}</span>)</>}
              </p>
            )}
            <p>Get alerts for your teams in your phone’s notification panel, like any other app, even when Matchday Arena is closed.</p>
            <button type="button" className="alerts-btn" onClick={turnPushOn} disabled={pushBusy}>
              {pushBusy ? 'Turning on…' : 'Turn on phone notifications'}
            </button>
            {pushError && <p className="alerts-push-error" role="alert">{PUSH_ERROR[pushError] || PUSH_ERROR.server}</p>}
          </>
        )}
      </div>

      {/* Phone notifications on: that permission is already handled above. */}
      {!pushEnabled && !needsInstall && (
        <div className={`alerts-perm is-${perm}`}>
          <p>{PERMISSION_TEXT[perm]}</p>
          {perm === 'default' && <button type="button" className="alerts-btn" onClick={ask}>Allow notifications</button>}
        </div>
      )}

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
                  {t.logo ? <img src={darkCrest(t.logo)} alt="" width="24" height="24" loading="lazy" /> : <span className="alerts-team-blank" aria-hidden="true" />}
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
