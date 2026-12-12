import { useEffect, useMemo, useState } from 'react';
import { usePlayerSeasonLog, usePlayerRecords, usePlayerRecentMatches } from '../../hooks/useMatches';
import { usePlayerCareer } from '../../hooks/usePlayerStats.js';
import { seasonSums } from '../../ui/careerRecord.js';

const SERIES = {
  outfield: [{ key: 'goals', name: 'Goals', tone: 'is-a' }, { key: 'assists', name: 'Assists', tone: 'is-b' }],
  keeper: [{ key: 'cleanSheets', name: 'Clean sheets', tone: 'is-a' }],
};
const STEPS = [1, 2, 5, 10, 20, 25, 50, 100];
const shown = (n, k) => `${n[k]}${n.floor?.includes(k) ? '+' : ''}`;
// "2011–12" -> "11–12"; a calendar season stays "2026".
const short = (label) => (label.length > 4 ? label.slice(2) : label);

/** True once the element has been on screen (at once where the browser can't tell). */
function useSeen(ready) {
  const [node, setNode] = useState(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (seen || !ready || !node) return undefined;
    const observer = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) setSeen(true); });
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, ready, seen]);
  return [setNode, seen];
}

/**
 * Goals and assists season by season, for club (keepers: clean sheets). It is
 * one request per competition per season, so it waits until scrolled to, and
 * shares them with the card's all-time view. Nothing for a single season.
 */
export default function SeasonTrend({ card }) {
  const { id, isKeeper, retired } = card;
  // Not before the matches above are in: their placeholder is short, which would leave the chart on screen for a moment.
  const recent = usePlayerRecentMatches(id, { enabled: Boolean(id && !retired) });
  const [ref, seen] = useSeen(retired || !recent.isPending);
  const log = usePlayerSeasonLog(id);
  const q = usePlayerRecords(id, 'all', log.data, { enabled: Boolean(seen && log.data?.length) });
  const career = usePlayerCareer(id, card, q.data?.records);
  const { seasons, wiki } = career;
  // Goals can come from Wikipedia alone; clean sheets and assists are ESPN's.
  const ready = !career.isLoading && (q.data || (wiki && !isKeeper && (q.isError || log.data?.length === 0)));
  const data = useMemo(() => (ready ? seasonSums(career.rows) : null), [ready, career.rows]);

  if (seasons.length < 2 || (data && data.length < 2)) return null;
  const series = isKeeper ? SERIES.keeper : SERIES.outfield;
  const title = isKeeper ? 'Clean sheets by season' : 'Goals and assists by season';
  return (
    <section ref={ref} className="pp-card pp-box pp-trend" aria-labelledby="pp-trend-h" aria-busy={!data && !q.isError}>
      <div className="pp-box-head">
        <h2 id="pp-trend-h" className="pc-h">{title}</h2>
        {series.length > 1 && (
          <ul className="pt-legend">
            {series.map((s) => <li key={s.key}><span className={`pt-key ${s.tone}`} aria-hidden="true" />{s.name}</li>)}
          </ul>
        )}
      </div>
      {q.isError && !data ? (
        <div className="pc-retry">
          <p className="pc-note">Couldn&apos;t load the seasons.</p>
          <button type="button" className="pc-btn" onClick={() => q.refetch()}>Try again</button>
        </div>
      ) : !data ? (
        <span className="pc-skel pt-skel" aria-hidden="true" />
      ) : (
        <>
          <Columns data={data} series={series} title={title} isKeeper={isKeeper} />
          <p className="pc-note pc-small">
            For club. {isKeeper ? 'From ESPN’s records.' : wiki ? 'Goals: Wikipedia. Assists: ESPN, which is missing some matches.' : 'From ESPN’s records, which are missing older matches.'} Tap a season for its numbers.
            {!isKeeper && data.some((d) => d.numbers.assists == null) && ' Some older seasons have no assists on record.'}
            {q.data?.failed > 0 && ' Some competitions didn’t load, so these may be short.'}
          </p>
        </>
      )}
    </section>
  );
}

/** Stacked columns, one a season. Hover, tap or arrow keys show a season's numbers. */
function Columns({ data, series, title, isKeeper }) {
  const [active, setActive] = useState(null);
  // One column takes the tab key; arrows move from it.
  const [focused, setFocused] = useState(data.length - 1);
  const totals = data.map((d) => series.reduce((a, s) => a + (d.numbers[s.key] || 0), 0));
  const max = Math.max(1, ...totals);
  const step = STEPS.find((s) => max / s <= 4) || STEPS[STEPS.length - 1];
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  // Numbers on the best season and the latest only; the tooltip has the rest.
  const labelled = new Set([totals.indexOf(Math.max(...totals)), data.length - 1]);
  // Season names that fit: about eight, counting back from the latest.
  const every = data.length <= 8 ? 1 : Math.ceil(data.length / 7);

  const onKey = (e) => {
    const to = { ArrowLeft: focused - 1, ArrowRight: focused + 1, Home: 0, End: data.length - 1 }[e.key];
    if (to == null || to < 0 || to >= data.length) return;
    e.preventDefault();
    e.currentTarget.querySelectorAll('.pt-col')[to].focus();
  };
  const tip = active == null ? null : data[active];
  // Beside the column, on the side with room, so it stays inside the card.
  const beside = tip && (active < data.length / 2
    ? { left: `calc(${((active + 1) / data.length) * 100}% + 6px)` }
    : { right: `calc(${(1 - active / data.length) * 100}% + 6px)` });

  return (
    <div className="pt">
      <div className="pt-plot" onMouseLeave={() => setActive(null)}>
        {ticks.map((t) => (
          <span key={t} className="pt-grid" style={{ bottom: `${(t / top) * 100}%` }} aria-hidden="true"><span>{t}</span></span>
        ))}
        <div className="pt-cols" role="group" aria-label={title} onKeyDown={onKey}>
          {data.map((d, i) => {
            const n = d.numbers;
            const last = [...series].reverse().find((s) => n[s.key] > 0);
            const parts = series.map((s) => (n[s.key] == null ? `${s.name.toLowerCase()} not on record` : `${shown(n, s.key)} ${s.name.toLowerCase()}`));
            return (
              <button
                key={d.year}
                type="button"
                className={`pt-col ${active === i ? 'is-active' : ''}`}
                tabIndex={i === focused ? 0 : -1}
                aria-label={`${d.label}: ${parts.join(', ')}, ${n.apps ?? 0} apps`}
                onMouseEnter={() => setActive(i)}
                onClick={() => setActive(i)}
                onFocus={() => { setActive(i); setFocused(i); }}
                onBlur={() => setActive(null)}
              >
                {series.map((s) => (n[s.key] > 0
                  ? <span key={s.key} className={`pt-seg ${s.tone} ${s === last ? 'is-top' : ''}`} style={{ height: `${(n[s.key] / top) * 100}%` }} />
                  : null))}
                {labelled.has(i) && <span className="pt-val" aria-hidden="true">{totals[i]}</span>}
              </button>
            );
          })}
        </div>
        {tip && (
          <div className="pt-tip" aria-hidden="true" style={beside}>
            <p className="pt-tip-h">{tip.label}</p>
            {series.map((s) => (
              <p key={s.key}>
                <span className={`pt-line ${s.tone}`} aria-hidden="true" />
                <b>{tip.numbers[s.key] == null ? '–' : shown(tip.numbers, s.key)}</b> {s.name.toLowerCase()}
              </p>
            ))}
            {isKeeper && tip.numbers.conceded != null && <p><b>{shown(tip.numbers, 'conceded')}</b> conceded</p>}
            <p><b>{tip.numbers.apps ?? 0}</b> apps</p>
          </div>
        )}
      </div>
      <div className="pt-x" aria-hidden="true">
        {data.map((d, i) => <span key={d.year}>{(data.length - 1 - i) % every === 0 ? short(d.label) : ''}</span>)}
      </div>
    </div>
  );
}
