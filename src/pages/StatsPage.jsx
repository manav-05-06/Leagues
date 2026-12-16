import { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { KeyRound, LogOut, RefreshCw } from 'lucide-react';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import DailyDevicesChart from '../components/stats/DailyDevicesChart.jsx';
import BarList from '../components/stats/BarList.jsx';
import FeedbackInbox from '../components/stats/FeedbackInbox.jsx';
import { paths } from '../routes.js';
import { RANGES, MAX_DAYS, dailyRows, summarize, formatCount, longDay, shortDay, sourceItems, featureSummary } from '../ui/siteStats.js';
import './StatsPage.css';

// The stats key (STATS_SECRET) stays in this browser: localStorage when
// "Remember" is ticked, else only for this tab.
const KEY_NAME = 'matchday-stats-key';

function savedKey() {
  try { return localStorage.getItem(KEY_NAME) || sessionStorage.getItem(KEY_NAME) || ''; } catch { return ''; }
}
function saveKey(key, remember) {
  try {
    (remember ? localStorage : sessionStorage).setItem(KEY_NAME, key);
  } catch { /* kept in memory for this visit */ }
}
function forgetKey() {
  try { localStorage.removeItem(KEY_NAME); sessionStorage.removeItem(KEY_NAME); } catch { /* nothing kept */ }
}

async function fetchSiteStats(key, range) {
  // In the header, not the address, so the key doesn't end up in logs or history.
  const res = await fetch(`/api/visits?days=${MAX_DAYS}&range=${range}`, { headers: { Authorization: `Bearer ${key}` }, cache: 'no-store' });
  if (res.status === 401) throw Object.assign(new Error('That key didn’t work. Check it matches STATS_SECRET in Vercel.'), { badKey: true });
  if (!res.ok) throw new Error(res.status === 503
    ? 'Counting isn’t available right now: check the Upstash Redis variables in Vercel.'
    : `Couldn’t load the numbers (${res.status}).`);
  return res.json();
}

function KeyForm({ error, onKey }) {
  const [value, setValue] = useState('');
  const [remember, setRemember] = useState(true);
  const submit = (e) => {
    e.preventDefault();
    const key = value.trim();
    if (!key) return;
    saveKey(key, remember);
    onKey(key);
  };
  return (
    <form className="st-key" onSubmit={submit}>
      <KeyRound size={28} aria-hidden="true" className="st-key-icon" />
      <h1 className="st-title">Site stats</h1>
      <p className="st-sub">Private numbers for the site owner. Enter your stats key: the <code>STATS_SECRET</code> set in Vercel.</p>
      <label className="st-field">
        <span>Stats key</span>
        <input type="password" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" spellCheck="false" required />
      </label>
      <label className="st-check">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        Remember on this device
      </label>
      {error && <p className="st-error" role="alert">{error}</p>}
      <button type="submit" className="st-btn st-btn-primary">Show stats</button>
    </form>
  );
}

function Tile({ label, value, note }) {
  return (
    <div className="st-tile">
      <span className="st-tile-label">{label}</span>
      <span className="st-tile-value">{value}</span>
      {note && <span className="st-tile-note">{note}</span>}
    </div>
  );
}

function TopList({ items, linkFor }) {
  if (!items?.length) return <p className="st-empty">None opened yet.</p>;
  return (
    <ol className="st-top-list">
      {items.map((item) => (
        <li key={item.id}>
          <Link to={linkFor(item)}>{item.name || `#${item.id}`}</Link>
          <span className="st-top-count">{formatCount(item.count)}</span>
        </li>
      ))}
    </ol>
  );
}

function Breakdown({ breakdown, days }) {
  const sources = useMemo(() => sourceItems(breakdown?.sources), [breakdown]);
  const f = useMemo(() => featureSummary(breakdown?.features), [breakdown]);
  const stale = breakdown && breakdown.range !== days;
  return (
    <div className={stale ? 'st-breakdown is-stale' : 'st-breakdown'} aria-busy={stale || undefined}>
      <section className="st-card" aria-labelledby="st-src-h">
        <div className="st-card-head">
          <h2 id="st-src-h" className="st-h2">Where visitors came from</h2>
          <span className="st-card-note">first visit of the day, per device</span>
        </div>
        <BarList items={sources} showShare empty="No sources counted in this period yet." />
      </section>

      <section className="st-card" aria-labelledby="st-open-h">
        <div className="st-card-head">
          <h2 id="st-open-h" className="st-h2">Most opened</h2>
          <span className="st-card-note">times each page was opened</span>
        </div>
        <div className="st-two">
          <div>
            <h3 className="st-h3">Matches</h3>
            <TopList items={breakdown?.top?.match} linkFor={(i) => paths.match({ id: i.id })} />
          </div>
          <div>
            <h3 className="st-h3">Teams</h3>
            <TopList items={breakdown?.top?.team} linkFor={(i) => paths.team({ id: i.id, name: i.name })} />
          </div>
        </div>
      </section>

      <section className="st-card" aria-labelledby="st-use-h">
        <div className="st-card-head">
          <h2 id="st-use-h" className="st-h2">What visitors use</h2>
        </div>
        <div className="st-tiles st-tiles-inner">
          <Tile label="Share taps" value={formatCount(f.sharesTotal)} note="times a Share button was tapped" />
          <Tile label="Visits from shared links" value={formatCount(f.arrivedFromShares)} note="pages opened from a share" />
          <Tile
            label="Installs from the suggestion"
            value={f.install.rate == null ? '–' : `${Math.round(f.install.rate * 100)}%`}
            note={`${formatCount(f.install.installed)} installed · ${formatCount(f.install.shown)} shown · ${formatCount(f.install.dismissed)} “Not now”`}
          />
          <Tile label="Phone alerts on" value={formatCount(breakdown?.pushSubscribers)} note="devices subscribed now" />
          <Tile label="Beat the model picks" value={formatCount(f.picks)} note="matches picked on the predictions page" />
          <Tile label="Guessing games" value={formatCount(f.guessGames)} note={`daily puzzles started, plus ${formatCount(f.practiceGames)} in practice`} />
        </div>
        <div className="st-three">
          <div>
            <h3 className="st-h3">Share taps, by button</h3>
            <BarList items={f.shares} empty="No shares yet." />
          </div>
          <div>
            <h3 className="st-h3">Follows and stars ({formatCount(f.followsTotal)})</h3>
            <BarList items={f.follows} empty="No follows yet." />
          </div>
          <div>
            <h3 className="st-h3">Match tabs opened</h3>
            <BarList items={f.tabs} empty="No tabs opened yet." />
          </div>
        </div>
      </section>
    </div>
  );
}

function Stats({ statsKey, data, days, setDays, updatedAt, refreshing, onRefresh, onForget }) {
  const rows = useMemo(() => dailyRows(data, days), [data, days]);
  const s = useMemo(() => summarize(data, days), [data, days]);
  const time = updatedAt ? new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';

  return (
    <>
      <header className="st-head">
        <div>
          <h1 className="st-title">Site stats</h1>
          <p className="st-sub">Devices that opened the site. Days are UTC{time && ` · updated ${time}`}</p>
        </div>
        <div className="st-actions">
          <button type="button" className="st-btn" onClick={onRefresh} disabled={refreshing}>
            <RefreshCw size={16} aria-hidden="true" className={refreshing ? 'st-spin' : undefined} /> Refresh
          </button>
          <button type="button" className="st-btn" onClick={onForget}>
            <LogOut size={16} aria-hidden="true" /> Forget key
          </button>
        </div>
      </header>

      <section className="st-top" aria-label="All time and today">
        <div className="st-hero">
          <span className="st-tile-label">Devices, all time</span>
          <span className="st-hero-value">{formatCount(s.allTime)}</span>
          <span className="st-tile-note">different devices since counting began</span>
        </div>
        <Tile label="Active today" value={formatCount(data?.today?.active)} note={shortDay(data?.today?.day)} />
        <Tile label="New today" value={formatCount(data?.today?.new)} note="first visit ever" />
      </section>

      <div className="st-range" role="group" aria-label="Period">
        {RANGES.map((r) => (
          <button key={r.days} type="button" className={`st-chip ${days === r.days ? 'is-active' : ''}`} aria-pressed={days === r.days} onClick={() => setDays(r.days)}>
            Last {r.label}
          </button>
        ))}
      </div>

      <section className="st-tiles" aria-label={`Last ${days} days`}>
        <Tile label="New devices" value={formatCount(s.newInRange)} note={`first visits in ${days} days`} />
        <Tile label="Daily active, average" value={formatCount(s.avgActive)} note="devices a day" />
        <Tile
          label="Busiest day"
          value={s.busiest ? formatCount(s.busiest.active) : '–'}
          note={s.busiest ? longDay(s.busiest.day) : 'no visits yet'}
        />
        <Tile
          label="Returning visits"
          value={s.returningShare == null ? '–' : `${Math.round(s.returningShare * 100)}%`}
          note="of daily visits were by devices that had been before"
        />
      </section>

      <section className="st-card" aria-labelledby="st-chart-h">
        <div className="st-card-head">
          <h2 id="st-chart-h" className="st-h2">Devices per day</h2>
          <ul className="st-legend" aria-label="Legend">
            <li><i className="dd-key dd-key-returning" aria-hidden="true" />Returning</li>
            <li><i className="dd-key dd-key-new" aria-hidden="true" />New</li>
          </ul>
        </div>
        {s.empty && <p className="st-empty">No visits counted in this period yet. They appear here as people open the site.</p>}
        <DailyDevicesChart rows={rows} />
        <details className="st-table-wrap">
          <summary>Show as a table</summary>
          <table className="st-table">
            <thead><tr><th scope="col">Day</th><th scope="col">Active</th><th scope="col">New</th><th scope="col">Returning</th></tr></thead>
            <tbody>
              {[...rows].reverse().map((r) => (
                <tr key={r.day}>
                  <th scope="row">{longDay(r.day)}</th>
                  <td>{formatCount(r.active)}</td>
                  <td>{formatCount(r.new)}</td>
                  <td>{formatCount(r.returning)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>

      <FeedbackInbox statsKey={statsKey} />

      <Breakdown breakdown={data?.breakdown} days={days} />

      <section className="st-notes" aria-label="How these are counted">
        <h2 className="st-h2">How these are counted</h2>
        <ul>
          <li><strong>Active</strong>: devices that opened the site that day, each counted once a day. <strong>New</strong>: a device’s first visit ever. <strong>Returning</strong>: active minus new.</li>
          <li>Active devices can’t be added across days into “unique” visitors (a device that came on 3 days counts 3 times), so a period shows its average and busiest day. New devices do add up.</li>
          <li>Clearing site data, a private window or another browser counts as a new device. Your own visits count too.</li>
          <li><strong>Where visitors came from</strong> is read from the page that linked here, once a day per device. Links made with the share buttons are marked, so they count as “Shared link” even from apps that hide where a click came from. Many apps do hide it, so “Direct or unknown” includes some of those.</li>
          <li><strong>What visitors use</strong> counts each share tap, follow, tab and page opened, not people: one person tapping Share 3 times counts 3. Browsers don’t reliably say whether a share went through, so “Visits from shared links” is the number that shows shares working.</li>
          <li>For countries, devices and every page, see Analytics in the Vercel dashboard.</li>
        </ul>
      </section>
    </>
  );
}

/** /stats: the owner's visitor numbers from /api/visits. Not linked from the site, not indexed. */
export default function StatsPage() {
  useDocumentHead({ kind: 'static', page: 'stats' });
  const [key, setKey] = useState(savedKey);
  const [days, setDays] = useState(30);
  const { data, error, isLoading, isFetching, dataUpdatedAt, refetch } = useQuery({
    queryKey: ['site-stats', key, days],
    queryFn: () => fetchSiteStats(key, days),
    placeholderData: keepPreviousData,
    enabled: Boolean(key),
    retry: false,
    staleTime: 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
  });

  const forget = () => { forgetKey(); setKey(''); };

  let body;
  if (!key || error?.badKey) {
    body = <KeyForm error={error?.badKey ? error.message : ''} onKey={setKey} />;
  } else if (isLoading) {
    body = <div className="st-loading" aria-busy="true"><span className="sr-only">Loading stats…</span><div className="st-skel" /><div className="st-skel" /></div>;
  } else if (error) {
    body = (
      <div className="st-key">
        <h1 className="st-title">Site stats</h1>
        <p className="st-error" role="alert">{error.message}</p>
        <div className="st-actions">
          <button type="button" className="st-btn st-btn-primary" onClick={() => refetch()}>Try again</button>
          <button type="button" className="st-btn" onClick={forget}>Use another key</button>
        </div>
      </div>
    );
  } else {
    body = <Stats statsKey={key} data={data} days={days} setDays={setDays} updatedAt={dataUpdatedAt} refreshing={isFetching} onRefresh={() => refetch()} onForget={forget} />;
  }

  return <div className="content-layout"><div className="st">{body}</div></div>;
}
