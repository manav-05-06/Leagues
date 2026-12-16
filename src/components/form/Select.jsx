import { ChevronDown } from 'lucide-react';

/**
 * The site's dropdown: a real <select> (keyboard, screen readers and phone
 * pickers just work) in the site's style. Browsers that can style the open
 * list do (styles/controls.css); the others show their own, in dark.
 * @param size 'sm' for tight spots; `className` goes on the wrapper.
 */
export default function Select({ size, className = '', children, ...props }) {
  return (
    <span className={['ui-select', size === 'sm' && 'is-sm', className].filter(Boolean).join(' ')}>
      <select {...props}>{children}</select>
      <ChevronDown size={14} aria-hidden="true" className="ui-select-arrow" />
    </span>
  );
}
