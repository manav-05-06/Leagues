import { Share, SquarePlus } from 'lucide-react';
import Modal from './Modal.jsx';

/** iPhone and iPad: Safari has no install dialog, so these are the Share-menu steps. */
export default function InstallSteps({ isOpen, onClose }) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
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
  );
}
