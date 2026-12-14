import { Link, useLocation } from 'react-router-dom';
import { PlayCircle, Users, Star, Info, Percent } from 'lucide-react';
import Modal from '../Modal.jsx';
import { paths } from '../../routes.js';
import InstallButton from '../InstallButton.jsx';

export default function MoreSheet({ isOpen, onClose }) {
  const { pathname } = useLocation();

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className="more-sheet-modal"
      ariaLabel="More navigation options"
    >
      <h2 className="more-sheet-title">More</h2>
      <div className="more-sheet-list">
        <Link
          to={paths.predictions()}
          onClick={onClose}
          className="more-sheet-link"
          aria-current={pathname === '/predictions' ? 'page' : undefined}
        >
          <Percent size={20} color="var(--accent-primary, #00ff87)" />
          <span>This week’s predictions</span>
        </Link>

        <Link
          to={paths.replay()}
          onClick={onClose}
          className="more-sheet-link"
          aria-current={pathname === '/replay' ? 'page' : undefined}
        >
          <PlayCircle size={20} color="var(--accent-primary, #00ff87)" />
          <span>Replay</span>
        </Link>

        <Link
          to={paths.players()}
          onClick={onClose}
          className="more-sheet-link"
          aria-current={pathname === '/players' ? 'page' : undefined}
        >
          <Users size={20} color="var(--accent-secondary, #00f2fe)" />
          <span>Players</span>
        </Link>

        <Link
          to={paths.saved()}
          onClick={onClose}
          className="more-sheet-link"
          aria-current={pathname === '/saved' ? 'page' : undefined}
        >
          <Star size={20} color="#ffd700" fill="#ffd700" />
          <span>Saved</span>
        </Link>

        <Link
          to={paths.about()}
          onClick={onClose}
          className="more-sheet-link"
          aria-current={pathname === '/about' ? 'page' : undefined}
        >
          <Info size={20} color="var(--text-muted, #94a89d)" />
          <span>About</span>
        </Link>

        <InstallButton variant="sheet" onDone={onClose} />
      </div>
    </Modal>
  );
}
