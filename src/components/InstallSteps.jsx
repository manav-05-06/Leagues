import { useState } from 'react';
import { Copy, Ellipsis, Share, SquarePlus } from 'lucide-react';
import Modal from './Modal.jsx';
import { iosBrowserFromUA, iosSupportsPush, iosVersionFromUA } from '../ui/iosBrowser.js';

const SHARE_ICON = <Share size={16} aria-label="(the square with an arrow)" />;

/** Where the Share button is, per iOS browser. */
function shareStep(browser) {
  if (browser === 'chrome') return <>Tap <strong>Share</strong> {SHARE_ICON} at the right of Chrome&apos;s address bar.</>;
  if (browser === 'edge' || browser === 'firefox') {
    return <>Open the browser menu (<strong>☰</strong> or <Ellipsis size={16} aria-label="three dots" />), then tap <strong>Share</strong> {SHARE_ICON}.</>;
  }
  return (
    <>
      Tap <strong>Share</strong> {SHARE_ICON} in Safari&apos;s toolbar. On iOS 26, tap <Ellipsis size={16} aria-label="three dots" /> first, then <strong>Share</strong>.
    </>
  );
}

/**
 * iPhone and iPad: there is no install dialog, so these are the Share-menu steps
 * for the browser in use. Inside an app's built-in browser (Instagram, Facebook…)
 * Add to Home Screen isn't offered, so it says to open the page in Safari first.
 */
export default function InstallSteps({ isOpen, onClose }) {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent || '';
  const browser = iosBrowserFromUA(ua);
  const oldIOS = !iosSupportsPush(iosVersionFromUA(ua));
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + '/');
      setCopied(true);
    } catch { /* clipboard blocked: the address is shown below */ }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className="install-steps-modal"
      ariaLabel="Add Matchday Arena to your Home Screen"
    >
      <h2 className="install-steps-title">Add to Home Screen</h2>
      {browser === 'inapp' ? (
        <>
          <p className="install-steps-lead">
            You&apos;re in another app&apos;s built-in browser, which can&apos;t add apps to your Home Screen. Open Matchday Arena in Safari first.
          </p>
          <ol className="install-steps">
            <li>
              <span className="install-steps-n">1</span>
              <span>Tap <Ellipsis size={16} aria-label="the menu" /> or <strong>Share</strong> and choose <strong>Open in Safari</strong> (or <strong>Open in browser</strong>).</span>
            </li>
            <li>
              <span className="install-steps-n">2</span>
              <span>No such option? Copy the link and paste it into Safari: <strong>{typeof window === 'undefined' ? '' : window.location.host}</strong></span>
            </li>
            <li>
              <span className="install-steps-n">3</span>
              <span>In Safari, tap the <strong>Install</strong> button again for the next steps.</span>
            </li>
          </ol>
          <button type="button" className="alerts-btn install-steps-copy" onClick={copyLink}>
            <Copy size={15} aria-hidden="true" /> {copied ? 'Link copied' : 'Copy link'}
          </button>
        </>
      ) : (
        <>
          <p className="install-steps-lead">Open Matchday Arena like an app, full screen, straight from your Home Screen.</p>
          <ol className="install-steps">
            <li>
              <span className="install-steps-n">1</span>
              <span>{shareStep(browser)}</span>
            </li>
            <li>
              <span className="install-steps-n">2</span>
              <span>Scroll down (or tap <strong>View More</strong>) and tap <strong>Add to Home Screen</strong> <SquarePlus size={16} aria-hidden="true" />.</span>
            </li>
            <li>
              <span className="install-steps-n">3</span>
              <span>Leave <strong>Open as Web App</strong> on if you see it, and tap <strong>Add</strong>.</span>
            </li>
            <li>
              <span className="install-steps-n">4</span>
              <span>Open Matchday Arena <strong>from the Home Screen icon</strong>. Phone notifications only work from there, so follow your teams and turn them on in <strong>Saved</strong>.</span>
            </li>
          </ol>
          {oldIOS && (
            <p className="install-steps-note">Phone notifications need iOS 16.4 or later. Update your iPhone in Settings → General → Software Update.</p>
          )}
          {browser === 'safari' && (
            <p className="install-steps-note">Don&apos;t see Add to Home Screen? You may be inside another app&apos;s browser: open this page in Safari first.</p>
          )}
        </>
      )}
    </Modal>
  );
}
