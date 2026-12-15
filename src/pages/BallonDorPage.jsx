import { useEffect, useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Select from '../components/form/Select.jsx';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useAppStore } from '../store.js';
import { useBallonDor } from '../hooks/useBallonDor.js';
import { useDocumentHead } from '../hooks/useDocumentHead';
import { ballonDorYears, ballonDorYear, mostWins, pointsText } from '../ui/ballonDor.js';
import { paths } from '../routes.js';
import './BallonDorPage.css';

/**
 * The men's Ballon d'Or: every year's first three (/ballon-dor), and one
 * year's whole ranking (/ballon-dor/2025). Players ESPN knows link to their page.
 */
export default function BallonDorPage() {
  const { year } = useParams();
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  useEffect(() => { setActiveTab('players'); }, [setActiveTab]);
  const { data, isLoading, isError, refetch } = useBallonDor();
  const years = useMemo(() => ballonDorYears(data), [data]);
  const picked = useMemo(() => (year ? ballonDorYear(data, year) : null), [data, year]);
  const winner = picked?.rows.find((r) => r.rank === 1);
  useDocumentHead({ kind: 'static', page: 'ballon-dor', year: picked ? picked.year : null, winner: winner?.name || null });

  return (
    <div className="content-layout">
      <div className="bd">
        <nav className="bd-crumb" aria-label="Breadcrumb">
          <Link to={paths.players()}>Players</Link>
          {year && <><span aria-hidden="true"> › </span><Link to={paths.ballonDor()}>Ballon d&apos;Or</Link></>}
        </nav>
        {isLoading && <div className="bd-skel" aria-busy="true"><span className="sr-only">Loading…</span></div>}
        {isError && (
          <div className="bd-note">
            <p>Couldn&apos;t load the Ballon d&apos;Or rankings.</p>
            <button type="button" className="bd-btn" onClick={() => refetch()}>Try again</button>
          </div>
        )}
        {data && (year ? <YearRanking picked={picked} years={years} /> : <AllYears data={data} years={years} />)}
        {data && (
          <p className="bd-source">
            Men&apos;s award. Rankings from <a href={data.source} target="_blank" rel="noopener noreferrer">Wikipedia</a> and its
            page for each year, under <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>.
          </p>
        )}
      </div>
    </div>
  );
}

function PlayerName({ p }) {
  return p.espnId ? <Link to={paths.player({ id: p.espnId, name: p.name })}>{p.name}</Link> : p.name;
}

function AllYears({ data, years }) {
  const top = mostWins(data);
  return (
    <>
      <header className="bd-head">
        <h1 className="bd-title">Ballon d&apos;Or winners</h1>
        <p className="bd-sub">Every men&apos;s winner since {years[years.length - 1].year}, with second and third. Pick a year for everyone in the ranking.</p>
      </header>

      <section className="bd-sec" aria-labelledby="bd-most-h">
        <h2 id="bd-most-h" className="bd-h">Won it more than once</h2>
        <ol className="bd-most">
          {top.map((p) => (
            <li key={p.key}>
              <span className="bd-most-n">{p.years.length}</span>
              <span>
                <span className="bd-most-name"><PlayerName p={p} /></span>
                <span className="bd-most-years">{[...p.years].reverse().join(', ')}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section className="bd-sec" aria-labelledby="bd-all-h">
        <h2 id="bd-all-h" className="bd-h">Every year</h2>
        <table className="bd-table bd-years">
          <thead>
            <tr><th scope="col">Year</th><th scope="col">Winner</th><th scope="col" className="bd-wide">Second</th><th scope="col" className="bd-wide">Third</th></tr>
          </thead>
          <tbody>
            {years.map((y) => (
              <tr key={y.year}>
                <th scope="row"><Link to={paths.ballonDor(y.year)} aria-label={`${y.year} full ranking`}>{y.year}</Link></th>
                {y.cancelled
                  ? <td colSpan={3} className="bd-none">Not awarded, because of the pandemic</td>
                  : (
                    <>
                      <td className="bd-win"><Placed list={y.top} rank={1} /></td>
                      <td className="bd-wide"><Placed list={y.top} rank={2} /></td>
                      <td className="bd-wide"><Placed list={y.top} rank={3} /></td>
                    </>
                  )}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

/** Whoever came first, second or third; two when they tied, a dash when a tie above took the place. */
function Placed({ list, rank }) {
  const at = list.filter((p) => p.rank === rank);
  if (!at.length) return <span className="bd-club">–</span>;
  return at.map((p) => (
    <span key={p.key} className="bd-who">
      <span className="bd-name"><PlayerName p={p} /></span>
      <span className="bd-club">{p.club}</span>
    </span>
  ));
}

function YearRanking({ picked, years }) {
  const navigate = useNavigate();
  if (!picked) {
    return (
      <div className="bd-note">
        <h1 className="bd-title">No ranking for that year</h1>
        <p>The Ballon d&apos;Or rankings here run from {years[years.length - 1].year} to {years[0].year}.</p>
        <Link className="bd-btn" to={paths.ballonDor()}>See every year</Link>
      </div>
    );
  }
  const i = years.findIndex((y) => y.year === picked.year);
  const older = years[i + 1];
  const newer = years[i - 1];
  const share = picked.year >= 2010 && picked.year <= 2015;
  const unvoted = picked.rows.some((r) => r.rank == null);
  return (
    <>
      <header className="bd-head">
        <h1 className="bd-title">Ballon d&apos;Or {picked.year}</h1>
        <div className="bd-nav">
          {older && <Link className="bd-btn" to={paths.ballonDor(older.year)}><ChevronLeft size={16} aria-hidden="true" />{older.year}</Link>}
          <label>
            <span className="sr-only">Year</span>
            <Select value={picked.year} onChange={(e) => navigate(paths.ballonDor(e.target.value))}>
              {years.map((y) => <option key={y.year} value={y.year}>{y.year}</option>)}
            </Select>
          </label>
          {newer && <Link className="bd-btn" to={paths.ballonDor(newer.year)}>{newer.year}<ChevronRight size={16} aria-hidden="true" /></Link>}
        </div>
      </header>
      {picked.cancelled ? <p className="bd-none">Not awarded in {picked.year}, because of the pandemic.</p> : (
        <section className="bd-sec">
          <table className="bd-table">
            <caption className="sr-only">The whole {picked.year} ranking</caption>
            <thead>
              <tr>
                <th scope="col">#</th><th scope="col">Player</th><th scope="col" className="bd-wide">Country</th>
                <th scope="col" className="bd-num">{share ? 'Vote' : 'Points'}</th>
              </tr>
            </thead>
            <tbody>
              {picked.rows.map((r) => (
                <tr key={r.key} className={r.rank === 1 ? 'is-first' : undefined}>
                  <td className="bd-rank">{r.rank ?? '–'}</td>
                  <th scope="row">
                    <span className="bd-who">
                      <span className="bd-name"><PlayerName p={r} /></span>
                      <span className="bd-club">{r.club}</span>
                    </span>
                  </th>
                  <td className="bd-wide">{r.country}</td>
                  <td className="bd-num">{pointsText(r.points, picked.year) || '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {unvoted && <p className="bd-source">– in the first column: nominated, but got no votes.</p>}
        </section>
      )}
    </>
  );
}
