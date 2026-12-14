import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Download, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useAppStore } from '../store.js';
import { promptInstall } from '../pwa.js';
import { useInstallState } from '../hooks/useInstallState.js';
import { countVisit, dismissNudge, nudgeReason, readNudge, writeNudge } from '../ui/installNudge.js';
import InstallSteps from './InstallSteps.jsx';
import { trackFeature } from '../track.js';

// A returning visitor sees the page first; after a follow, the follow's own
// message comes first.
export const RETURN_DELAY_MS = 20 * 1000;
export const FOLLOW_DELAY_MS = 2500;

const followCount = (s) => s.followedTeams.length + s.followedPlayers.length + s.favorites.length;

/**
 * A small card suggesting the app, at the moments it helps (see
 * src/ui/installNudge.js for when). At most once per visit.
 */
export default function InstallNudge() {
  const installState = useInstallState();
  const { pathname } = useLocation();
  const follows = useAppStore(followCount);
  const [record, setRecord] = useState(() => countVisit(globalThis.localStorage, globalThis.sessionStorage));
  const [justFollowed, setJustFollowed] = useState(false);
  const [visible, setVisible] = useState(false);
  const [shownThisVisit, setShownThisVisit] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  // When this visit started: snoozes are counted in days, so this is precise enough.
  const [now] = useState(() => Date.now());

  // Following something new (not unfollowing, and not what was saved before).
  const [prevFollows, setPrevFollows] = useState(follows);
  if (follows !== prevFollows) {
    setPrevFollows(follows);
    if (follows > prevFollows) setJustFollowed(true);
  }

  const reason = shownThisVisit ? null : nudgeReason({ installState, record, justFollowed, now, pathname });

  useEffect(() => {
    if (!reason) return undefined;
    const timer = setTimeout(() => {
      setVisible(true);
      setShownThisVisit(true);
      trackFeature('install:shown');
    }, reason === 'follow' ? FOLLOW_DELAY_MS : RETURN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [reason]);

  // Installed meanwhile (e.g. from the top bar's button): nothing to suggest.
  const open = visible && Boolean(installState);

  const notNow = () => {
    trackFeature('install:dismissed');
    const next = dismissNudge(readNudge(globalThis.localStorage), Date.now());
    writeNudge(globalThis.localStorage, next);
    setRecord(next);
    setVisible(false);
  };

  const install = async () => {
    if (installState === 'ios') {
      setVisible(false);
      setShowSteps(true);
      return;
    }
    const accepted = await promptInstall();
    if (accepted) {
      trackFeature('install:accepted');
      setVisible(false);
      toast.success('Matchday Arena is installed. Open it from your home screen or apps.');
    } else {
      notNow(); // closed the browser's dialog: same as "Not now"
    }
  };

  const ios = installState === 'ios';
  let lead = 'Open it full screen from your home screen, and get goal alerts even when it’s closed.';
  if (justFollowed) {
    lead = ios
      ? 'On iPhone, alerts for what you follow arrive only when Matchday Arena is on your Home Screen.'
      : 'Get alerts for what you follow even when the site is closed, and open it in one tap.';
  }

  return (
    <>
      {open && (
        <aside className="install-nudge" aria-label="Install the app">
          <div className="install-nudge-icon" aria-hidden="true"><Download size={20} /></div>
          <div className="install-nudge-text">
            <p className="install-nudge-title">Add Matchday Arena to your {ios ? 'Home Screen' : 'phone or computer'}</p>
            <p className="install-nudge-lead">{lead}</p>
            <div className="install-nudge-actions">
              <button type="button" className="install-nudge-go" onClick={install}>
                {ios ? 'Show me how' : 'Install'}
              </button>
              <button type="button" className="install-nudge-later" onClick={notNow}>Not now</button>
            </div>
          </div>
          <button type="button" className="install-nudge-close" onClick={notNow} aria-label="Not now">
            <X size={18} aria-hidden="true" />
          </button>
        </aside>
      )}
      <InstallSteps isOpen={showSteps} onClose={() => setShowSteps(false)} />
    </>
  );
}
