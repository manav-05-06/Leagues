import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award } from 'lucide-react';
import { useBallonDor } from '../../hooks/useBallonDor.js';
import { ballonDorRecord } from '../../ui/ballonDor.js';
import { ordinal } from '../../ui/teamPage.js';
import { paths } from '../../routes.js';

const FIRST = 5;

/** The player's Ballon d'Or wins and every year they were in the ranking. Nothing if never. */
export default function BallonDorRecord({ id, name, born }) {
  const { data } = useBallonDor();
  const rec = useMemo(() => ballonDorRecord(data, { id, name, born }), [data, id, name, born]);
  const [all, setAll] = useState(false);
  if (!rec) return null;
  const n = rec.entries.length;
  const won = rec.wins.length;
  return (
    <section className={`pp-card pp-box pp-bdo ${won ? 'is-winner' : ''}`} aria-labelledby="pp-bdo-h">
      <div className="pp-box-head">
        <h2 id="pp-bdo-h" className="pc-h">Ballon d&apos;Or</h2>
        <Link className="pp-more" to={paths.ballonDor()}>All winners</Link>
      </div>
      <p className="pp-bdo-sum">
        <Award size={20} aria-hidden="true" />
        <span>
          {won > 0
            ? <><b>{won === 1 ? 'Winner' : `${won}-time winner`}</b> · {[...rec.wins].reverse().join(', ')}</>
            : <><b>{rec.best ? `Best finish ${rec.best}${ordinal(rec.best)}` : 'Nominated'}</b></>}
          {' · '}in the ranking {n === 1 ? 'once' : `${n} times`}
        </span>
      </p>
      <ol className="pp-bdo-list">
        {(all ? rec.entries : rec.entries.slice(0, FIRST)).map((e) => (
          <li key={e.year}>
            <Link className="pp-bdo-row" to={paths.ballonDor(e.year)}>
              <span className="pp-bdo-year">{e.year}</span>
              <span className={`pp-bdo-rank ${e.rank === 1 ? 'is-first' : ''}`}>{e.rank ? `${e.rank}${ordinal(e.rank)}` : 'No votes'}</span>
              <span className="pp-sub pp-bdo-club">{e.club}</span>
            </Link>
          </li>
        ))}
      </ol>
      {!all && n > FIRST && (
        <button type="button" className="pc-btn" onClick={() => setAll(true)}>Show all {n} years</button>
      )}
    </section>
  );
}
