import { useId, useRef, useState } from 'react';
import SearchField from '../form/SearchField.jsx';
import { findByName } from '../../ui/guess.js';
import { darkCrest } from '../../ui/crest.js';

/** Type a name, pick it from the list: that's the guess. `detail(item)`: the small text beside a name. */
export default function GuessInput({ list, exclude, label, placeholder, nothing, detail, onGuess }) {
  const id = useId();
  const box = useRef(null);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const options = findByName(list, text, { exclude });
  const open = text.trim() !== '';

  const choose = (item) => {
    setText('');
    setActive(0);
    onGuess(item.id);
    box.current?.querySelector('input')?.focus();
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape' && open) { e.preventDefault(); setText(''); return; }
    if (!options.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i + step + options.length) % options.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(options[active]);
    }
  };

  return (
    <div className="gs-input" ref={box}>
      <SearchField
        size="lg"
        value={text}
        onChange={(v) => { setText(v); setActive(0); }}
        onKeyDown={onKeyDown}
        label={label}
        placeholder={placeholder}
        clearLabel="Clear"
        role="combobox"
        aria-expanded={open && options.length > 0}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={options.length ? `${id}-${active}` : undefined}
      />
      {open && options.length > 0 && (
        <ul className="gs-options" id={id} role="listbox" aria-label={label}>
          {options.map((o, i) => (
            <li
              key={o.id}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerMove={() => setActive(i)}
              onPointerDown={(e) => e.preventDefault()} // keeps the keyboard up on phones
              onClick={() => choose(o)}
            >
              <img src={darkCrest(o.logo || o.team.logo, 48)} alt="" width="24" height="24" />
              <span className="gs-option-name">{o.name}</span>
              <span className="gs-option-detail">{detail(o)}</span>
            </li>
          ))}
        </ul>
      )}
      {open && options.length === 0 && <p className="gs-options gs-none" role="status">{nothing}</p>}
    </div>
  );
}
