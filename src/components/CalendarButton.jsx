import { CalendarPlus } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { fixturesCalendar, calendarFileName } from '../ui/calendar.js';

/**
 * Downloads the team's upcoming fixtures as a calendar file (.ics) that
 * Google, Apple and Outlook calendars import; times show in local time.
 */
export default function CalendarButton({ team, matches, linkFor }) {
  const usable = (matches || []).filter((m) => !m.postponed && m.date);
  if (!usable.length) return null;

  const download = () => {
    const { ics, count } = fixturesCalendar({
      team,
      matches: usable,
      siteUrl: window.location.origin,
      linkFor,
    });
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = calendarFileName(team?.name);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast.success(`${count} ${count === 1 ? 'fixture' : 'fixtures'} saved. Open the file to add them to your calendar.`);
  };

  return (
    <button type="button" className="tp-btn tp-cal-btn" onClick={download}>
      <CalendarPlus size={16} aria-hidden="true" />
      Add to calendar
      <span className="sr-only"> ({usable.length} {usable.length === 1 ? 'fixture' : 'fixtures'})</span>
    </button>
  );
}
