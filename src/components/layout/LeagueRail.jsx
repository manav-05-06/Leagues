import { Link } from 'react-router-dom';
import { ALL_LEAGUES } from '../../constants/leagues.js';
import { paths } from '../../routes.js';

const GROUPS = [
  ['top', 'Leagues'],
  ['cups', 'Cups'],
  ['global', 'Worldwide'],
  ['international', 'International'],
];

/** Every competition, down the left side of the matches pages on wide screens (the chips do this job on smaller ones). */
export default function LeagueRail({ selected = 'all' }) {
  const item = (league) => {
    const active = selected === league.id;
    return (
      <li key={league.id}>
        <Link
          to={league.id === 'all' ? paths.home() : paths.league(league.id)}
          className="rail-link"
          aria-current={active ? 'page' : undefined}
        >
          {league.logo
            ? <img src={league.logo} alt="" width="18" height="18" loading="lazy" />
            : <span className="rail-icon" aria-hidden="true">{league.icon}</span>}
          <span>{league.name}</span>
        </Link>
      </li>
    );
  };

  return (
    <nav className="rail" aria-label="Competitions">
      <ul>{ALL_LEAGUES.filter((l) => l.id === 'all').map(item)}</ul>
      {GROUPS.map(([category, label]) => (
        <section key={category} aria-labelledby={`rail-${category}`}>
          <h2 id={`rail-${category}`}>{label}</h2>
          <ul>{ALL_LEAGUES.filter((l) => l.category === category).map(item)}</ul>
        </section>
      ))}
    </nav>
  );
}
