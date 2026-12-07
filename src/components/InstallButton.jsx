import { useState } from 'react';
import { Download, Share, SquarePlus } from 'lucide-react';
import { toast } from 'react-hot-toast';
import Modal from './Modal.jsx';
import { promptInstall } from '../pwa.js';
import { useInstallState } from '../hooks/useInstallState.js';

/**
 * "Install app" control. Shows only when installing is possible:
 * Chrome, Edge and Android get the browser's dialog; iPhone and iPad get the
 * Share-menu steps, since Safari has no install prompt.
 * variant: 'topbar' (icon button, label from tablet up) or 'sheet' (a row in the More sheet).
 */
export default function InstallButton({ variant = 'topbar', onDone }) {
  const state = useInstallState();
  const [showSteps, setShowSteps] = useState(false);
  if (!state) return null;

  const onClick = async () => {
    if (state === 'ios') {
      setShowSteps(true);
      return;
    }
    const accepted = await promptInstall();
    if (accepted) toast.success('Matchday Arena is installed. Open it from your home screen or apps.');
    onDone?.();
  };

  return (
    <>
      <button
        type="button"
        className={variant === 'sheet' ? 'more-sheet-link install-sheet-btn' : 'install-btn'}
        onClick={onClick}
        aria-label={variant === 'topbar' ? 'Install Matchday Arena as an app' : undefined}
      >
        <Download size={variant === 'sheet' ? 20 : 17} aria-hidden="true" />
        <span className={variant === 'topbar' ? 'install-btn-label' : undefined}>
          {variant === 'sheet' ? 'Install app' : 'Install'}
        </span>
      </button>

      <Modal
        isOpen={showSteps}
        onClose={() => { setShowSteps(false); onDone?.(); }}
        className="install-steps-modal"
        ariaLabel="Add Matchday Arena to your Home Screen"
      >
        <h2 className="install-steps-title">Add to Home Screen</h2>
        <p className="install-steps-lead">Open Matchday Arena like an app, full screen, straight from your Home Screen.</p>
        <ol className="install-steps">
          <li>
            <span className="install-steps-n">1</span>
            <span>Tap <strong>Share</strong> <Share size={16} aria-label="(the square with an arrow)" /> in Safari&apos;s toolbar.</span>
          </li>
          <li>
            <span className="install-steps-n">2</span>
            <span>Scroll down and tap <strong>Add to Home Screen</strong> <SquarePlus size={16} aria-hidden="true" />.</span>
          </li>
          <li>
            <span className="install-steps-n">3</span>
            <span>Tap <strong>Add</strong>. The icon appears on your Home Screen.</span>
          </li>
        </ol>
      </Modal>
    </>
  );
}
