import { Link } from 'react-router-dom';
import { usePlayerCareerPath } from '../../hooks/useMatches';
import { usePlayerCareer } from '../../hooks/usePlayerStats.js';
import { careerSpells } from '../../ui/careerRecord.js';
import { paths } from '../../routes.js';

/**
 * Every club, then national team, with the years: from the full record, or
 * ESPN's list when there isn't one. Nothing when neither has any.
 */
export default function CareerPath({ card }) {
  const path = usePlayerCareerPath(card.id);
  const career = usePlayerCareer(card.id, card, null);
  if (career.isLoading || path.isLoading) return null;
  const full = Boolean(career.wiki?.clubs.length);
  const data = full ? careerSpells(career.rows, career.wiki, path.data, card.retired ? null : card.team?.id) : path.data;
  if (!data) return null;
  return (
    <section className="pp-card pp-box" aria-labelledby="pp-career-h">
      <h2 id="pp-career-h" className="pc-h">Career</h2>
      {data.clubs.length > 0 && <Teams list={data.clubs} label="Clubs" />}
      {data.national.length > 0 && (
        <>
          <h3 className="pp-h3">National team</h3>
          <Teams list={data.national} label="National teams" />
        </>
      )}
      <p className="pc-note pc-small">
        {full
          ? <>Seasons they played in, from <a href={career.wiki.url} target="_blank" rel="noreferrer">Wikipedia</a>. Reserve teams left out.</>
          : 'From ESPN’s records: early clubs can be missing, and loans overlap the parent club.'}
      </p>
    </section>
  );
}

function Teams({ list, label }) {
  return (
    <ol className="pp-path" aria-label={`${label}, latest first`}>
      {list.map((t) => {
        const body = (
          <>
            {t.logo ? <img src={t.logo} alt="" width="24" height="24" loading="lazy" /> : <span className="pp-blank" aria-hidden="true" />}
            <span className="pp-path-name">{t.name}</span>
            <span className="pp-path-years">{t.years}</span>
          </>
        );
        return (
          <li key={t.key || t.id}>
            {/* A club ESPN doesn't list them at has no page to go to. */}
            {t.id ? <Link className="pp-path-row" to={paths.team(t)}>{body}</Link> : <span className="pp-path-row">{body}</span>}
          </li>
        );
      })}
    </ol>
  );
}
