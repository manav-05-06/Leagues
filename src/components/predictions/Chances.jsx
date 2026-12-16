import CountUp from '../motion/CountUp.jsx';
import { useInView } from '../../hooks/useInView.js';
import { percents } from '../../ui/weekPredictions.js';
import { kitColors } from '../../ui/predictionColors.js';

/** The chances of a home win, a draw and an away win: a bar in the two kits, and the numbers under it. */
export default function Chances({ match }) {
  const [ref, seen] = useInView();
  const p = percents(match.win_probability);
  const colors = kitColors(match);
  const { home, away } = match;
  const parts = [['home', home.name, home.short], ['draw', 'Draw'], ['away', away.name, away.short]];
  return (
    <div className="wp-chances" ref={ref}>
      <div
        className={`wp-bar fills ${seen ? '' : 'is-waiting'}`}
        role="img"
        aria-label={`${home.name} win ${p.home}%, draw ${p.draw}%, ${away.name} win ${p.away}%`}
      >
        {parts.filter(([k]) => p[k] > 0).map(([k]) => (
          <span key={k} className={`is-${k}`} style={{ width: `${p[k]}%`, background: colors[k] }} />
        ))}
      </div>
      <div className="wp-labels" aria-hidden="true">
        {parts.map(([k, label, short]) => (
          <span key={k} className={match.pick === k ? 'is-pick' : undefined}>
            <span className={`wp-dot is-${k}`} style={{ background: colors[k] }} />
            <span className="wp-label-name" data-short={short || label}><span>{label}</span></span> <span><CountUp value={p[k]} run={seen} />%</span>
          </span>
        ))}
      </div>
    </div>
  );
}
