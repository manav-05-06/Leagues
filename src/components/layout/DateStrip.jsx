import { useRef, useEffect } from 'react';
import { Calendar } from 'lucide-react';
import { stripDays, dayParts, toIsoDateKey, getTodayIsoKey } from '../../ui/dateStrip.js';

export default function DateStrip({ selectedDate, onDateChange, isPlaceholderData }) {
  const dateInputRef = useRef(null);
  const activeBtnRef = useRef(null);
  const stripScrollRef = useRef(null);

  const todayKey = getTodayIsoKey();
  const currentKey = toIsoDateKey(selectedDate) || todayKey;
  const days = stripDays(todayKey);

  // Check if currentKey is outside the 15-day range
  const isBefore = currentKey < days[0];
  const isAfter = currentKey > days[days.length - 1];

  useEffect(() => {
    if (activeBtnRef.current) {
      activeBtnRef.current.scrollIntoView({
        inline: 'center',
        block: 'nearest',
        behavior: 'smooth',
      });
    }
  }, [currentKey]);

  const handleCalendarClick = () => {
    if (dateInputRef.current) {
      if (typeof dateInputRef.current.showPicker === 'function') {
        dateInputRef.current.showPicker();
      } else {
        dateInputRef.current.focus();
      }
    }
  };

  const handlePickerChange = (e) => {
    const val = e.target.value;
    if (val) {
      onDateChange(val);
    }
  };

  return (
    <div className="date-strip-container" role="region" aria-label="Date navigation">
      <div className="date-strip" ref={stripScrollRef} role="group" aria-label="Day selection">
        {/* Extra cell if selected date is before strip */}
        {isBefore && (
          <button
            type="button"
            ref={activeBtnRef}
            className="date-strip-cell active is-outside"
            aria-pressed="true"
            aria-label={dayParts(currentKey, todayKey).aria}
            onClick={() => onDateChange(currentKey)}
          >
            <span className="date-strip-top" aria-hidden="true">{dayParts(currentKey, todayKey).top}</span>
            <span className="date-strip-num tabular-nums" aria-hidden="true">{dayParts(currentKey, todayKey).num}</span>
          </button>
        )}

        {days.map((dateKey) => {
          const isActive = dateKey === currentKey;
          const isToday = dateKey === todayKey;
          const parts = dayParts(dateKey, todayKey);

          return (
            <button
              key={dateKey}
              type="button"
              ref={isActive ? activeBtnRef : null}
              className={`date-strip-cell ${isActive ? 'active' : ''} ${isToday ? 'is-today' : ''}`}
              aria-pressed={isActive}
              aria-label={parts.aria}
              onClick={() => onDateChange(dateKey)}
            >
              <span className="date-strip-top" aria-hidden="true">{parts.top}</span>
              <span className="date-strip-num tabular-nums" aria-hidden="true">{parts.num}</span>
            </button>
          );
        })}

        {/* Extra cell if selected date is after strip */}
        {isAfter && (
          <button
            type="button"
            ref={activeBtnRef}
            className="date-strip-cell active is-outside"
            aria-pressed="true"
            aria-label={dayParts(currentKey, todayKey).aria}
            onClick={() => onDateChange(currentKey)}
          >
            <span className="date-strip-top" aria-hidden="true">{dayParts(currentKey, todayKey).top}</span>
            <span className="date-strip-num tabular-nums" aria-hidden="true">{dayParts(currentKey, todayKey).num}</span>
          </button>
        )}

        {/* Date picker button */}
        <div className="date-strip-picker-wrapper">
          <button
            type="button"
            className="date-strip-picker-btn"
            onClick={handleCalendarClick}
            aria-label="Pick custom date"
            title="Pick a date"
          >
            <Calendar size={18} aria-hidden="true" />
          </button>
          <input
            ref={dateInputRef}
            type="date"
            value={currentKey}
            onChange={handlePickerChange}
            className="date-strip-hidden-input"
            aria-label="Choose custom date"
            tabIndex={-1}
          />
        </div>
      </div>

      {/* Indeterminate thin progress bar when placeholder data is shown */}
      {isPlaceholderData && (
        <div
          className="date-strip-progress-bar"
          role="progressbar"
          aria-label="Loading matches"
        />
      )}
    </div>
  );
}
