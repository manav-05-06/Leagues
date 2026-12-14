import { useState } from 'react';
import { Download } from 'lucide-react';
import { toast } from 'react-hot-toast';
import InstallSteps from './InstallSteps.jsx';
import { promptInstall } from '../pwa.js';
import { trackFeature } from '../track.js';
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
    if (accepted) trackFeature('install:accepted');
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

      <InstallSteps isOpen={showSteps} onClose={() => { setShowSteps(false); onDone?.(); }} />
    </>
  );
}
