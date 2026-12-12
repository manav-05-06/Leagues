import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { kickoffText } from '../ui/teamPage.js';
import './NextMatch.css';

/** A team's live or next match, big, with a countdown (team and player pages). */
export default function NextMatch({ m, team, to }) {
  const live = m.state === 'in';
  // Tick each minute so the countdown and "Today"/"Tomorrow" stay right (e.g. past midnight).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => clearInterval(t);
  }, []);
  const { when, countdown } = kickoffText(m.date, now);
  const us = { name: team.name, logo: team.logo };
  const them = { name: m.opponent.name, logo: m.opponent.logo };
  const [left, right] = m.home ? [us, them] : [them, us];
  return (
    <Link to={to} className={`tp-next ${live ? 'is-live' : ''}`} aria-label={`${live ? 'Live now' : 'Next match'}: ${left.name} v ${right.name}, ${live ? m.detail : when}`}>
      <span className="tp-next-top">
        {live
          ? <span className="tp-live"><span className="tp-live-dot" aria-hidden="true" />Live {m.detail}</span>
          : <span className="tp-next-label">Next match</span>}
        {m.competition && <span className="tp-sub">{m.competition}</span>}
      </span>
      <span className="tp-next-body">
        <span className="tp-next-team is-left">
          <span className="tp-next-name">{left.name}</span>
          {left.logo ? <img src={left.logo} alt="" width="56" height="56" /> : <span className="tp-opp-blank" aria-hidden="true" />}
        </span>
        <span className="tp-next-mid">
          {live
            ? <span className="tp-next-score">{m.home ? `${m.gf ?? 0}–${m.ga ?? 0}` : `${m.ga ?? 0}–${m.gf ?? 0}`}</span>
            : <>
              <span className="tp-next-when">{when}</span>
              {countdown && <span className="tp-next-count">{countdown}</span>}
            </>}
        </span>
        <span className="tp-next-team is-right">
          {right.logo ? <img src={right.logo} alt="" width="56" height="56" /> : <span className="tp-opp-blank" aria-hidden="true" />}
          <span className="tp-next-name">{right.name}</span>
        </span>
      </span>
      <span className="tp-next-cta">Match centre <ChevronRight size={14} aria-hidden="true" /></span>
    </Link>
  );
}
