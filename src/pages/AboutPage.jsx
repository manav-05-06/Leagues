import { Link } from 'react-router-dom';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import { paths } from '../routes.js';
import PageHead from '../components/layout/PageHead.jsx';
import './AboutPage.css';

const XG_PARTS = [
  ['Distance and angle', 'How far out the shot was, and how much of the goal the player could see.'],
  ['Shot type and body part', 'Headers against shots with the foot, volleys against controlled finishes.'],
  ['Phase of play', 'Open play, fast counter-attacks, corners, free kicks and penalties (always 0.78 xG).'],
];
const MODEL_LEAGUES = ['Premier League', 'La Liga', 'Serie A', 'Bundesliga', 'Ligue 1', 'Champions League'];

export default function AboutPage() {
  useDocumentHead({ kind: 'static', page: 'about' });

  return (
    <div className="about">
      <PageHead title="About Matchday Arena" sub="Where the data comes from, and how expected goals and win chances are worked out." />

      <section>
        <h2>How expected goals (xG) works</h2>
        <p>
          Expected goals (xG) measures how likely a shot is to become a goal, based on what happened with thousands of similar
          attempts. Each shot gets an xG value between <strong>0.00</strong> (no chance) and <strong>1.00</strong> (certain goal).
        </p>
        <dl className="about-parts">
          {XG_PARTS.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}
        </dl>
      </section>

      <section>
        <h2>Win chances and live analytics</h2>
        <p>
          Before kick-off, our model rates each team’s attack and defence from its past matches (goals and shots), with recent
          matches counting for more. It adds home advantage to work out the win, draw and loss chances. During live matches,
          the chances update after every shot, goal and card.
        </p>
        <p><Link to={paths.accuracy()}>See how accurate our predictions have been, league by league</Link></p>
      </section>

      <section>
        <h2>Where the data comes from</h2>
        <p>
          Fixtures, live match timelines, squads and league tables come from ESPN’s public website data. Matchday Arena is an
          independent fan site, not affiliated with or endorsed by ESPN or any league or club. Our own open-source analytics
          (xG, shot maps and momentum) cover six competitions:
        </p>
        <ul>{MODEL_LEAGUES.map((name) => <li key={name}>{name}</li>)}</ul>
      </section>

      <section>
        <h2>Honest numbers</h2>
        <p>
          We don’t publish clickbait headlines or invent stats. When a line-up is predicted or picked automatically, we say so.
          We also check our predictions against what really happened, and publish how often they were right.
        </p>
      </section>
    </div>
  );
}
