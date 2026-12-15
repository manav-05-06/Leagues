import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// Popups open right now, newest last. Only the top one answers the keyboard, so
// Escape on a player card opened over a match closes the card, not both.
const openModals = [];
// The page's own scroll setting, put back when the last popup closes. One value
// for all of them: two popups closing together don't close in a fixed order.
let pageOverflow = '';

/**
 * A popup. With `heading` it's a panel: title bar, optional `tools` (search,
 * filters) that stay put, and a body that scrolls; on phones it comes up from
 * the bottom. Without one the caller lays out everything but the close button.
 * Focus goes to the element marked `data-autofocus` (not on touch screens,
 * where it would throw up the keyboard), else to the close button.
 */
export default function Modal({
  isOpen = true,
  onClose,
  title,
  heading,
  tools,
  ariaLabel,
  ariaLabelledBy,
  className = '',
  overlayClassName = '',
  style,
  overlayStyle,
  children
}) {
  const modalRef = useRef(null);
  const closeBtnRef = useRef(null);
  const prevFocusedElement = useRef(null);
  // Latest onClose without re-running the effect below: callers often pass a
  // new function each render, and re-running it would yank focus back to the
  // close button (e.g. on every live-score poll).
  const headingId = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  useEffect(() => {
    if (!isOpen) return;

    const self = {};
    if (!openModals.length) {
      pageOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openModals.push(self);
    prevFocusedElement.current = document.activeElement;

    const focusTimer = setTimeout(() => {
      const wanted = window.matchMedia?.('(hover: hover)').matches && modalRef.current?.querySelector('[data-autofocus]');
      (wanted || closeBtnRef.current || modalRef.current)?.focus();
    }, 50);

    const handleKeyDown = (e) => {
      if (openModals.at(-1) !== self) return;
      // Inside an open dropdown list: Escape closes the list, not the popup.
      if (e.target?.tagName === 'OPTION') return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current?.();
        return;
      }

      if (e.key === 'Tab' && modalRef.current) {
        const focusableElements = modalRef.current.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusableElements.length === 0) return;

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === firstElement) {
            e.preventDefault();
            lastElement.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      clearTimeout(focusTimer);
      openModals.splice(openModals.indexOf(self), 1);
      if (!openModals.length) document.body.style.overflow = pageOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      if (prevFocusedElement.current && typeof prevFocusedElement.current.focus === 'function') {
        prevFocusedElement.current.focus();
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const closeButton = (
    <button
      ref={closeBtnRef}
      type="button"
      className="modal-close"
      onClick={onClose}
      aria-label="Close dialog"
      title="Close"
    >
      <X size={18} aria-hidden="true" />
    </button>
  );
  const labelledBy = ariaLabelledBy || (heading && !ariaLabel ? headingId : undefined);

  // On <body>: a popup opened inside another would otherwise scroll with it.
  return createPortal(
    <div
      className={`modal-overlay ${heading ? 'has-panel' : ''} ${overlayClassName}`.trim()}
      onClick={onClose}
      style={overlayStyle}
    >
      <div
        ref={modalRef}
        className={`modal-content ${heading ? 'is-panel' : ''} ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel || (!labelledBy ? title || 'Dialog' : undefined)}
        aria-labelledby={labelledBy}
        onClick={(e) => e.stopPropagation()}
        tabIndex={-1}
        style={style}
      >
        {heading ? (
          <>
            <div className="modal-head">
              <h2 id={headingId} className="modal-title">{heading}</h2>
              {closeButton}
            </div>
            {tools && <div className="modal-tools">{tools}</div>}
            <div className="modal-body">{children}</div>
          </>
        ) : (
          <>
            {closeButton}
            {children}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
