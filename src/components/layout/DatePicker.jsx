import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { dayParts, monthWeeks, parseDate, shiftDate, shiftMonth, toIsoDateKey } from '../../ui/dateStrip.js';
import './DatePicker.css';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const YEARS_BACK = 20;
const SWIPE_PX = 50;
const CHOICE_COLUMNS = 4; // as in .dp-choices

/**
 * Small calendar that drops down from the date strip's button. Its title goes
 * from days to months to years, for dates further away. A click outside or
 * Escape closes it. Arrow keys move by day and week, Page Up/Down by month
 * (with Shift, by year), Home/End to the ends of the week.
 * @param value, today  "YYYY-MM-DD"
 * @param anchorRef     the button that opened it: gets the focus back
 */
export default function DatePicker({ value, today, onPick, onClose, anchorRef }) {
  const thisYear = parseDate(today).getFullYear();
  const min = `${thisYear - YEARS_BACK}-01-01`;
  const max = `${thisYear + 1}-12-31`;
  const clamp = (key) => (key < min ? min : key > max ? max : key);

  // The day the keyboard is on. The month on show is always this day's month.
  const [cursor, setCursor] = useState(() => {
    const day = parseDate(value);
    return clamp(Number.isNaN(day.getTime()) ? today : toIsoDateKey(day));
  });
  const [view, setView] = useState('days'); // 'days' | 'months' | 'years'
  const boxRef = useRef(null);
  const cursorRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });
  const moveFocus = useRef(false);
  const swipeFrom = useRef(null);

  useEffect(() => {
    const anchor = anchorRef?.current;
    cursorRef.current?.focus({ preventScroll: true });
    const onPointerDown = (e) => {
      // The button closes it by itself.
      if (!boxRef.current?.contains(e.target) && !anchor?.contains(e.target)) onCloseRef.current();
    };
    const onEscape = (e) => {
      if (e.key !== 'Escape') return;
      onCloseRef.current();
      anchor?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onEscape);
    };
  }, [anchorRef]);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    cursorRef.current?.focus();
  }, [cursor, view]);

  const year = parseDate(cursor).getFullYear();
  const month = parseDate(cursor).getMonth();
  const goMonths = (n) => setCursor((c) => clamp(shiftMonth(c, n)));
  const show = (next) => {
    moveFocus.current = true;
    setView(next);
  };

  const pick = (key) => {
    onPick(key);
    onClose();
    anchorRef?.current?.focus({ preventScroll: true });
  };

  const onKeyDown = (e) => {
    const weekday = (parseDate(cursor).getDay() + 6) % 7; // Monday = 0
    const next = {
      ArrowLeft: () => shiftDate(cursor, -1),
      ArrowRight: () => shiftDate(cursor, 1),
      ArrowUp: () => shiftDate(cursor, -7),
      ArrowDown: () => shiftDate(cursor, 7),
      Home: () => shiftDate(cursor, -weekday),
      End: () => shiftDate(cursor, 6 - weekday),
      PageUp: () => shiftMonth(cursor, e.shiftKey ? -12 : -1),
      PageDown: () => shiftMonth(cursor, e.shiftKey ? 12 : 1),
    }[e.key];
    if (!next) return;
    e.preventDefault();
    const key = clamp(next());
    if (key === cursor) return;
    moveFocus.current = true;
    setCursor(key);
  };

  const onPointerUp = (e) => {
    const from = swipeFrom.current;
    swipeFrom.current = null;
    if (!from) return;
    const dx = e.clientX - from.x;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > 1.5 * Math.abs(e.clientY - from.y)) goMonths(dx < 0 ? 1 : -1);
  };

  // In the months view the arrows go by year; the years are all on show.
  const step = view === 'months' ? 12 : 1;
  const unit = view === 'months' ? 'year' : 'month';
  const shown = cursor.slice(0, view === 'months' ? 4 : 7);
  const title = view === 'days' ? `${MONTHS[month]} ${year}` : view === 'months' ? String(year) : 'Year';

  return (
    <div ref={boxRef} className="date-picker" role="dialog" aria-label="Pick a date">
      <div className="dp-nav">
        {view === 'years' ? <span className="dp-title">{title}</span> : (
          <button
            type="button"
            className="dp-title"
            aria-label={`${title}, choose a ${view === 'days' ? 'month' : 'year'}`}
            onClick={() => show(view === 'days' ? 'months' : 'years')}
          >
            {title}
            <ChevronDown size={12} aria-hidden="true" />
          </button>
        )}
        {view !== 'years' && (
          <>
            <button type="button" className="dp-arrow" onClick={() => goMonths(-step)} disabled={min.startsWith(shown)} aria-label={`Previous ${unit}`}>
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <button type="button" className="dp-today" onClick={() => pick(today)}>Today</button>
            <button type="button" className="dp-arrow" onClick={() => goMonths(step)} disabled={max.startsWith(shown)} aria-label={`Next ${unit}`}>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </>
        )}
      </div>
      <p className="sr-only" aria-live="polite">{MONTHS[month]} {year}</p>
      {view === 'months' && (
        <Choices
          label="Month"
          items={MONTHS.map((name, i) => ({ value: i, text: name.slice(0, 3), name }))}
          chosen={month}
          chosenRef={cursorRef}
          onChoose={(m) => { goMonths(m - month); show('days'); }}
        />
      )}
      {view === 'years' && (
        <Choices
          label="Year"
          items={Array.from({ length: YEARS_BACK + 2 }, (_, i) => ({ value: thisYear + 1 - i, text: thisYear + 1 - i }))}
          chosen={year}
          chosenRef={cursorRef}
          onChoose={(y) => { goMonths((y - year) * 12); show('months'); }}
        />
      )}
      {view === 'days' && <table
        role="grid"
        className="dp-grid"
        aria-label={`${MONTHS[month]} ${year}`}
        onKeyDown={onKeyDown}
        onPointerDown={(e) => { swipeFrom.current = { x: e.clientX, y: e.clientY }; }}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { swipeFrom.current = null; }}
      >
        <thead>
          <tr>
            {WEEKDAYS.map((d) => <th key={d} scope="col" abbr={d}>{d[0]}</th>)}
          </tr>
        </thead>
        <tbody key={`${year}-${month}`}>
          {monthWeeks(cursor).filter((week) => week.some((d) => d.inMonth)).map((week) => (
            <tr key={week[0].key}>
              {week.map(({ key, day, inMonth }) => {
                if (!inMonth) return <td key={key} />;
                const isCursor = key === cursor;
                const cls = ['dp-day', key === today && 'is-today', key === value && 'is-picked'];
                return (
                  <td key={key} role="gridcell" aria-selected={key === value}>
                    <button
                      type="button"
                      ref={isCursor ? cursorRef : null}
                      className={cls.filter(Boolean).join(' ')}
                      tabIndex={isCursor ? 0 : -1}
                      disabled={key < min || key > max}
                      aria-label={`${dayParts(key, today).aria} ${key.slice(0, 4)}`}
                      aria-current={key === today ? 'date' : undefined}
                      onClick={() => pick(key)}
                    >
                      {day}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>}
    </div>
  );
}

/** A small grid of months or years. Arrow keys move through it. */
function Choices({ label, items, chosen, chosenRef, onChoose }) {
  const onKeyDown = (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -CHOICE_COLUMNS, ArrowDown: CHOICE_COLUMNS }[e.key];
    if (!by) return;
    e.preventDefault();
    const buttons = [...e.currentTarget.children];
    buttons[buttons.indexOf(e.target) + by]?.focus();
  };
  return (
    <div className="dp-choices" role="group" aria-label={label} onKeyDown={onKeyDown}>
      {items.map(({ value, text, name }) => (
        <button
          key={value}
          type="button"
          ref={value === chosen ? chosenRef : null}
          className={`dp-day ${value === chosen ? 'is-picked' : ''}`}
          aria-label={name}
          aria-pressed={value === chosen}
          onClick={() => onChoose(value)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
