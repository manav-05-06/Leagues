import { useMemo } from 'react';
import InfoButton from './InfoButton';
import { percents } from '../../ui/percents.js';
import { usePrematchPrediction } from '../../hooks/usePrematchPrediction';
import MissingPlayers from './MissingPlayers';
import SlowServiceNote from '../SlowServiceNote';
import ShareButton from '../ShareButton';
import { paths } from '../../routes.js';
import { predictionShareText } from '../../ui/share.js';

const INFO_TEXT =
  "Our estimate of each result, based on the score, the time left, red cards and how good each team's chances have been. Before kickoff it uses each team's recent results.";

export default function PredictionCard({
  match,
  rosters,
  colors = { home: '#00ff87', away: '#00f2fe', draw: '#64748b' },
  onOpenAccuracy,
}) {
  const { data: prediction, isLoading, isError } = usePrematchPrediction(match);

  const home = match?.homeTeam || match?.home || {};
  const away = match?.awayTeam || match?.away || {};

  const winProb = prediction?.win_probability;

  const [pH, pD, pA] = useMemo(() => {
    if (!winProb) return [33, 34, 33];
    const p = percents(winProb);
    return [p.home, p.draw, p.away];
  }, [winProb]);

  const topScores = useMemo(() => {
    if (!prediction?.top_scores) return [];
    return prediction.top_scores.slice(0, 3);
  }, [prediction]);

  if (isLoading) {
    return (
      <div>
        <div className="analytics-skeleton-card" style={{ minHeight: '180px' }} />
        <SlowServiceNote />
      </div>
    );
  }

  if (isError || !prediction) {
    return (
      <div className="analytics-card">
        <div className="analytics-card-header">
          <h3 className="analytics-card-title">Prediction</h3>
          <InfoButton text={INFO_TEXT} />
        </div>
        <p style={{ color: 'var(--text-muted)', fontSize: '13px', margin: '8px 0' }}>
          No prediction for this league yet
        </p>
      </div>
    );
  }

  return (
    <div className="analytics-card">
      <div className="analytics-card-header">
        <h3 className="analytics-card-title">Prediction</h3>
        <div className="analytics-card-tools">
          <ShareButton
            iconOnly
            label="Share this prediction"
            what="prediction"
            path={paths.match(match)}
            title={`${home.name || 'Home'} v ${away.name || 'Away'}: prediction`}
            text={predictionShareText({ home: home.name, away: away.name, pH, pD, pA })}
          />
          <InfoButton text={INFO_TEXT} />
        </div>
      </div>

      {/* 3-Part Bar */}
      <div className="win-prob-bar-container">
        <div className="win-prob-track">
          <div
            className="win-prob-segment"
            style={{ width: `${pH}%`, backgroundColor: colors.home }}
          />
          <div
            className="win-prob-segment"
            style={{ width: `${pD}%`, backgroundColor: colors.draw }}
          />
          <div
            className="win-prob-segment"
            style={{ width: `${pA}%`, backgroundColor: colors.away }}
          />
        </div>

        {/* Labels under the bar */}
        <div className="win-prob-labels">
          <span className="win-prob-team-label">
            <span className="win-prob-dot" style={{ backgroundColor: colors.home }} />
            <span>{home.name || 'Home'} {pH}%</span>
          </span>
          <span className="win-prob-team-label" style={{ color: 'var(--text-muted)' }}>
            <span className="win-prob-dot" style={{ backgroundColor: colors.draw }} />
            <span>Draw {pD}%</span>
          </span>
          <span className="win-prob-team-label">
            <span className="win-prob-dot" style={{ backgroundColor: colors.away }} />
            <span>{away.name || 'Away'} {pA}%</span>
          </span>
        </div>
      </div>

      {/* Most likely scores chips */}
      {topScores.length > 0 && (
        <div style={{ marginTop: '8px' }}>
          <span
            style={{
              fontSize: '12px',
              fontWeight: 600,
              color: 'var(--text-muted)',
              display: 'block',
              marginBottom: '6px',
            }}
          >
            Most likely scores:
          </span>
          <div className="prematch-scores-chips">
            {topScores.map((s, idx) => (
              <span key={idx} className="score-chip">
                {s.home} - {s.away}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Once the line-ups are out: who's missing. The model doesn't know, so it's said separately. */}
      <MissingPlayers rosters={rosters} leagueSlug={match?.leagueSlug} home={home} away={away} />

      {/* Why: the model's own reasons (from its team ratings), when the API sends them */}
      {prediction.reasoning?.points?.length > 0 && (
        <div className="prediction-why">
          <p className="prediction-why-verdict">{prediction.reasoning.verdict}</p>
          <ul>
            {prediction.reasoning.points.map((point) => <li key={point}>{point}</li>)}
          </ul>
          <p className="prediction-why-note">Based on past matches only: the model doesn’t know about injuries or suspensions.</p>
        </div>
      )}

      {/* Link to accuracy */}
      {onOpenAccuracy && (
        <div style={{ marginTop: '4px' }}>
          <button
            type="button"
            onClick={onOpenAccuracy}
            className="accuracy-link-btn"
          >
            How accurate is this?
          </button>
        </div>
      )}
    </div>
  );
}
