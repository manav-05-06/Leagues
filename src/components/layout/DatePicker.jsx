import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Select from '../form/Select.jsx';
import { dayParts, monthWeeks, parseDate, quickDays, shiftDate, shiftMonth, toIsoDateKey } from '../../ui/dateStrip.js';
import './DatePicker.css';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const YEARS_BACK = 20;
const SWIPE_PX = 50;

/**
 * Small calendar that drops down from the date strip's button. A click outside
 * or Escape closes it. Arrow keys move by day and week, Page Up/Down by month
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
  const boxRef = useRef(null);
  const cursorRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });
  const movedByKey = useRef(false);
  const swipeFrom = useRef(null);

  useEffect(() => {
    const anchor = anchorRef?.current;
    cursorRef.current?.focus({ preventScroll: true });
    const onPointerDown = (e) => {
      // The button closes it by itself.
      if (!boxRef.current?.contains(e.target) && !anchor?.contains(e.target)) onCloseRef.current();
    };
    const onEscape = (e) => {
      // In an open month or year list, Escape closes just that list.
      if (e.key !== 'Escape' || e.target?.tagName === 'OPTION') return;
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
    if (!movedByKey.current) return;
    movedByKey.current = false;
    cursorRef.current?.focus();
  }, [cursor]);

  const year = parseDate(cursor).getFullYear();
  const month = parseDate(cursor).getMonth();
  const goMonths = (n) => setCursor((c) => clamp(shiftMonth(c, n)));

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
    movedByKey.current = true;
    setCursor(key);
  };

  const onPointerUp = (e) => {
    const from = swipeFrom.current;
    swipeFrom.current = null;
    if (!from) return;
    const dx = e.clientX - from.x;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > 1.5 * Math.abs(e.clientY - from.y)) goMonths(dx < 0 ? 1 : -1);
  };

  const years = Array.from({ length: YEARS_BACK + 2 }, (_, i) => thisYear + 1 - i);

  return (
    <div ref={boxRef} className="date-picker" role="dialog" aria-label="Pick a date">
      <div className="dp-nav">
        <button type="button" className="dp-arrow" onClick={() => goMonths(-1)} disabled={cursor.slice(0, 7) === min.slice(0, 7)} aria-label="Previous month">
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <Select size="sm" className="dp-month" aria-label="Month" value={month} onChange={(e) => goMonths(Number(e.target.value) - month)}>
          {MONTHS.map((name, i) => <option key={name} value={i}>{name}</option>)}
        </Select>
        <Select size="sm" className="dp-year" aria-label="Year" value={year} onChange={(e) => goMonths((Number(e.target.value) - year) * 12)}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </Select>
        <button type="button" className="dp-arrow" onClick={() => goMonths(1)} disabled={cursor.slice(0, 7) === max.slice(0, 7)} aria-label="Next month">
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
      <p className="sr-only" aria-live="polite">{MONTHS[month]} {year}</p>
      <table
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
            {WEEKDAYS.map((d) => <th key={d} scope="col" abbr={d}>{d.slice(0, 3)}</th>)}
          </tr>
        </thead>
        <tbody key={`${year}-${month}`}>
          {monthWeeks(cursor).filter((week) => week.some((d) => d.inMonth)).map((week) => (
            <tr key={week[0].key}>
              {week.map(({ key, day, inMonth, weekend }) => {
                const isCursor = key === cursor;
                const cls = ['dp-day', !inMonth && 'is-other', weekend && 'is-weekend', key === today && 'is-today', key === value && 'is-picked'];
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
      </table>
      <div className="dp-quick" role="group" aria-label="Shortcuts">
        {quickDays(today).map(({ key, label }) => (
          <button key={key} type="button" aria-pressed={key === value} onClick={() => pick(key)}>{label}</button>
        ))}
      </div>
    </div>
  );
}
