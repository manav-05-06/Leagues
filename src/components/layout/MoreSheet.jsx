import { Link, useLocation } from 'react-router-dom';
import { PlayCircle, Users, Star, Info, MessageSquare, Percent, CircleHelp } from 'lucide-react';
import Modal from '../Modal.jsx';
import { paths } from '../../routes.js';
import InstallButton from '../InstallButton.jsx';

export default function MoreSheet({ isOpen, onClose }) {
  const { pathname, state } = useLocation();

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      overlayClassName="is-bottom"
      heading="More"
    >
      <div className="more-sheet-list">
        <Link
          to={paths.predictions()}
          onClick={onClose}
          className="more-sheet-link"
          aria-current={pathname === '/predictions' ? 'page' : undefined}
        >
          <Percent size={20} className="more-sheet-icon" />
          <span>This week’s predictions</span>
        </Link>

        <Link
          to={paths.guess()}
          onClick={onClose}
          className="more-sheet-link"
          aria-current={pathname.startsWith('/guess') ? 'page' : undefined}
        >
          <CircleHelp size={20} className="more-sheet-icon" />
          <span>Guess the player</span>
        </Link>

        <Link
          to={paths.replay()}
          onClick={onClose}
          className="more-sheet-link"
          aria-current={pathname === '/replay' ? 'page' : undefined}
        >
          <PlayCircle size={20} className="more-sheet-icon" />
          <span>Replay</span>
        </Link>

        <Link
          to={paths.players()}
          onClick={onClose}
          className="more-sheet-link"
          aria-current={pathname === '/players' ? 'page' : undefined}
        >
          <Users size={20} className="more-sheet-icon" />
          <span>Players</span>
        </Link>

        <Link
          to={paths.saved()}
          onClick={onClose}
          className="more-sheet-link"
          aria-current={pathname === '/saved' ? 'page' : undefined}
        >
          <Star size={20} className="more-sheet-icon" />
          <span>Saved</span>
        </Link>

        <Link
          to={paths.about()}
          onClick={onClose}
          className="more-sheet-link"
          aria-current={pathname === '/about' ? 'page' : undefined}
        >
          <Info size={20} className="more-sheet-icon" />
          <span>About</span>
        </Link>

        <Link
          to={paths.feedback()}
          state={{ from: pathname === paths.feedback() ? state?.from : pathname }}
          onClick={onClose}
          className="more-sheet-link"
          aria-current={pathname === '/feedback' ? 'page' : undefined}
        >
          <MessageSquare size={20} className="more-sheet-icon" />
          <span>Feedback</span>
        </Link>

        <InstallButton variant="sheet" onDone={onClose} />
      </div>
    </Modal>
  );
}
