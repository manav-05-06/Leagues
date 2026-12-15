import { Search, X } from 'lucide-react';

/**
 * The site's search box: icon, input and a clear button once there's text.
 * @param onChange called with the text (not the event)
 * @param size     'lg' for a page's main search; `className` goes on the wrapper
 */
export default function SearchField({ value, onChange, label, clearLabel = 'Clear search', size, className = '', ...props }) {
  const clear = (e) => {
    const input = e.currentTarget.parentElement.querySelector('input');
    onChange('');
    input?.focus();
  };
  return (
    <div className={['ui-search', size === 'lg' && 'is-lg', className].filter(Boolean).join(' ')}>
      <Search size={size === 'lg' ? 20 : 16} aria-hidden="true" className="ui-search-icon" />
      <input
        type="search"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="off"
        spellCheck="false"
        enterKeyHint="search"
        {...props}
      />
      {value && (
        <button type="button" className="ui-search-clear" onClick={clear} aria-label={clearLabel}>
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
