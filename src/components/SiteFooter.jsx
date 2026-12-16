import { Link, useLocation } from 'react-router-dom';
import { paths } from '../routes.js';
import { useInView } from '../hooks/useInView.js';
import { ALL_LEAGUES } from '../constants/leagues.js';
import LogoMark from './icons/LogoMark.jsx';
import './SiteFooter.css';

const LEAGUE_GROUPS = [
  ['Leagues', ['top']],
  ['Cups', ['cups']],
  ['Rest of the world', ['global', 'international']],
];

const PAGES = [
  ['This week’s predictions', paths.predictions()],
  ['Prediction accuracy', paths.accuracy()],
  ['Guess the player', paths.guess()],
  ['Tactics board', paths.tactics()],
  ['Match replay', paths.replay()],
  ['About and data', paths.about()],
  ['Privacy', paths.privacy()],
];

export default function SiteFooter() {
  const { pathname, state } = useLocation();
  const [ref, seen] = useInView({ threshold: 0.05 });
  // So a message can say which page it's about (kept when already on the feedback page).
  const from = pathname === paths.feedback() ? state?.from : pathname;

  return (
    <footer ref={ref} className={`site-footer ${seen ? '' : 'is-waiting'}`}>
      <div className="sf-main">
        <div className="sf-brand">
          <Link to={paths.home()} className="sf-name"><LogoMark size={40} /><span>Matchday Arena</span></Link>
          <p>Live scores, expected goals, predictions, tactics boards and match replays across 19 competitions.</p>
          <Link to={paths.predictions()} className="sf-cta">Beat the model</Link>
        </div>

        {LEAGUE_GROUPS.map(([title, categories]) => (
          <section key={title}>
            <h2>{title}</h2>
            <ul>
              {ALL_LEAGUES.filter((l) => categories.includes(l.category)).map((l) => (
                <li key={l.id}>
                  <Link to={paths.league(l.id)}>
                    {l.logo
                      ? <img src={l.logo} alt="" width="20" height="20" loading="lazy" />
                      : <span className="sf-icon" aria-hidden="true">{l.icon}</span>}
                    {l.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <section>
          <h2>More</h2>
          <ul>
            {PAGES.map(([name, to]) => <li key={to}><Link to={to}>{name}</Link></li>)}
            <li><Link to={paths.feedback()} state={{ from }}>Feedback</Link></li>
          </ul>
        </section>
      </div>

      <div className="sf-small">
        <p>
          © {new Date().getFullYear()} Matchday Arena. Scores, fixtures and tables: ESPN.
          Expected goals and predictions: our own models.
        </p>
        <p>
          Matchday Arena is an independent fan site. It is not affiliated with, endorsed by or sponsored by ESPN or any league,
          competition or club. Team and competition names, crests and logos belong to their owners and are shown only to identify them.
          Player photos come from Wikipedia and Wikimedia Commons under their own licences; each player card credits its photo.
        </p>
      </div>
    </footer>
  );
}
