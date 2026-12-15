import { useMemo } from 'react';
import LineChart, { ChartTip } from './LineChart';
import InfoButton from './InfoButton';
import Legend from './Legend';
import { percents } from '../../ui/percents.js';

const WIN_DOMAIN = [0, 100];

const INFO_TEXT =
  "Our estimate of each result, based on the score, the time left, red cards and how good each team's chances have been. Before kickoff it uses each team's recent results.";

export default function WinChanceCard({
  winProb = {},
  status = 'post',
  homeName = 'Home',
  awayName = 'Away',
  colors = { home: '#00ff87', away: '#00f2fe', draw: '#64748b' },
  updatedSecondsAgo = null,
}) {
  const isLive = status === 'in' || status === 'live';
  const isFinished = status === 'post' || status === 'finished';

  const title = isLive
    ? "Who's going to win?"
    : isFinished
      ? 'How the match swung'
      : 'Prediction';

  const [pH, pD, pA] = useMemo(() => {
    const p = percents({ home: winProb.home, draw: winProb.draw, away: winProb.away });
    return [p.home, p.draw, p.away];
  }, [winProb.home, winProb.draw, winProb.away]);

  // Next goal probabilities for live match
  const nextGoal = winProb.next_goal;
  const nextGoalParts = useMemo(() => {
    if (!nextGoal) return null;
    // The middle share is "no more goals".
    const { home: ngH, draw: ngNone, away: ngA } = percents({ home: nextGoal.home, draw: nextGoal.none, away: nextGoal.away });
    const hShort = homeName.slice(0, 3).toUpperCase();
    const aShort = awayName.slice(0, 3).toUpperCase();
    return `Next goal: ${hShort} ${ngH}% · ${aShort} ${ngA}% · No more goals ${ngNone}%`;
  }, [nextGoal, homeName, awayName]);

  // Prepare minute-by-minute line chart data
  const history = winProb?.history;
  const chartData = useMemo(() => {
    if (!history || history.length < 2) return [];
    return history.map((pt) => {
      const { home: h, draw: d, away: a } = percents(pt);
      return {
        minute: pt.minute,
        label: pt.label || `${pt.minute}'`,
        home: h,
        draw: d,
        away: a,
        goal: pt.goal,
        red_card: pt.red_card,
        score: `${pt.home_score ?? 0} - ${pt.away_score ?? 0}`,
      };
    });
  }, [history]);

  const chartSeries = useMemo(() => [
    { key: 'home', color: colors.home, curve: 'monotone' },
    { key: 'draw', color: colors.draw, width: 1.5, dash: '4 4', curve: 'monotone' },
    { key: 'away', color: colors.away, curve: 'monotone' },
  ], [colors.home, colors.draw, colors.away]);

  // Goals: white dot in the scoring team's colour. Red cards: red dot.
  const chartMarkers = useMemo(() => [
    ...chartData.filter((d) => d.goal).map((d) => ({
      x: d.minute, y: d.goal === 'home' ? d.home : d.away,
      fill: '#ffffff', stroke: d.goal === 'home' ? colors.home : colors.away,
    })),
    ...chartData.filter((d) => d.red_card).map((d) => ({
      x: d.minute, y: d.red_card === 'home' ? d.home : d.away,
      fill: '#ff3366', stroke: '#ffffff', strokeWidth: 1.5,
    })),
  ], [chartData, colors.home, colors.away]);

  return (
    <div className="analytics-card">
      <div className="analytics-card-header">
        <h3 className="analytics-card-title">{title}</h3>
        <InfoButton text={INFO_TEXT} />
      </div>

      <span className="sr-only">
        Win chances: {homeName} {pH}%, Draw {pD}%, {awayName} {pA}%.
      </span>

      {/* 3-Part Probability Bar */}
      <div className="win-prob-bar-container">
        <div className="win-prob-track">
          <div
            className="win-prob-segment"
            style={{ width: `${pH}%`, backgroundColor: colors.home }}
            title={`${homeName}: ${pH}%`}
          />
          <div
            className="win-prob-segment"
            style={{ width: `${pD}%`, backgroundColor: colors.draw }}
            title={`Draw: ${pD}%`}
          />
          <div
            className="win-prob-segment"
            style={{ width: `${pA}%`, backgroundColor: colors.away }}
            title={`${awayName}: ${pA}%`}
          />
        </div>

        <div className="win-prob-labels">
          <span className="win-prob-team-label" style={{ color: colors.home }}>
            <span className="win-prob-dot" style={{ backgroundColor: colors.home }} />
            {homeName} {pH}%
          </span>
          <span style={{ color: colors.draw }}>
            Draw {pD}%
          </span>
          <span className="win-prob-team-label" style={{ color: colors.away }}>
            {awayName} {pA}%
            <span className="win-prob-dot" style={{ backgroundColor: colors.away }} />
          </span>
        </div>
      </div>

      {/* Live next-goal status */}
      {isLive && (nextGoalParts || updatedSecondsAgo != null) && (
        <div className="live-next-goal-row">
          <span>{nextGoalParts}</span>
          {updatedSecondsAgo != null && (
            <span>
              Updated {updatedSecondsAgo === 0 ? 'just now' : `${updatedSecondsAgo}s ago`}
            </span>
          )}
        </div>
      )}

      {/* History Line Chart */}
      {chartData.length >= 2 && (
        <div style={{ width: '100%', marginTop: '6px' }}>
          <LineChart
            data={chartData}
            yDomain={WIN_DOMAIN}
            yTickFormat={(v) => `${v}%`}
            series={chartSeries}
            markers={chartMarkers}
            renderTooltip={(d) => (
              <ChartTip title={<><span>{d.label}</span><span>Score: {d.score}</span></>}>
                <div style={{ color: colors.home }}>{homeName}: {d.home}%</div>
                <div style={{ color: colors.draw }}>Draw: {d.draw}%</div>
                <div style={{ color: colors.away }}>{awayName}: {d.away}%</div>
              </ChartTip>
            )}
          />

          <Legend
            homeName={homeName}
            homeColor={colors.home}
            awayName={awayName}
            awayColor={colors.away}
            showDraw={true}
            drawColor={colors.draw}
          />
        </div>
      )}
    </div>
  );
}
