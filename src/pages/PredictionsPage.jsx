import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { fetchModelAccuracy, fetchTrackRecord, fetchWeekPredictions } from '../analyticsApi';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import { paths } from '../routes.js';
import { darkCrest } from '../ui/crest.js';
import { summarizeAccuracy, summarizeTrackRecord, pct, leagueName } from '../ui/accuracy.js';
import { biggestMatch, groupByDay, leagueOptions, percents, kickoffTime, pickLabel, weekSummary } from '../ui/weekPredictions.js';
import { predictionShareText } from '../ui/share.js';
import PageHead from '../components/layout/PageHead.jsx';
import ShareButton from '../components/ShareButton';
import SlowServiceNote from '../components/SlowServiceNote';
import BeatModel, { PickButtons } from '../components/predictions/BeatModel.jsx';
import Chances from '../components/predictions/Chances.jsx';
import LeadPrediction from '../components/predictions/LeadPrediction.jsx';
import { useBeatModel, useNow } from '../hooks/useBeatModel.js';
import './PredictionsPage.css';

function Crest({ team }) {
  return team.logo
    ? <img src={darkCrest(team.logo, 64)} alt="" width="28" height="28" loading="lazy" />
    : <span className="wp-crest-blank" aria-hidden="true">{team.short?.slice(0, 3)}</span>;
}

function Saved({ match }) {
  if (!match.saved) return null;
  return (
    <span className="wp-saved" title="Saved before kick-off: this prediction counts in our track record and won't change.">
      <Lock size={12} aria-hidden="true" /> In the track record
    </span>
  );
}

const matchPath = ({ event_id: id, home, away }) => paths.match({ id, home: home.name, away: away.name });

function CardFoot({ match, saved = false }) {
  const { home, away, top_score: top, expected_goals: xg } = match;
  const p = percents(match.win_probability);
  return (
    <div className="wp-card-foot">
      <span className="wp-foot-facts">
        <span className="wp-nowrap">Model’s pick: <strong>{pickLabel(match)}</strong></span>
        {top && <> · <span className="wp-nowrap">Most likely {top.score}</span></>}
        {xg && <> · <span className="wp-nowrap">xG {xg.home.toFixed(1)}–{xg.away.toFixed(1)}</span></>}
      </span>
      {saved && <Saved match={match} />}
      <ShareButton
        iconOnly
        label={`Share the ${home.name} v ${away.name} prediction`}
        what="prediction"
        path={matchPath(match)}
        title={`${home.name} v ${away.name}: prediction`}
        text={predictionShareText({ home: home.name, away: away.name, pH: p.home, pD: p.draw, pA: p.away })}
      />
    </div>
  );
}

/** One match. The model's verdict shows; its reasons open under it (already open when the day has only this match). */
function MatchCard({ match, now, alone }) {
  const { home, away, reasoning } = match;
  return (
    <article className="wp-card">
      <div className="wp-card-meta">
        <span className="wp-time tabular-nums">{kickoffTime(match.kickoff)}</span>
        <span>{leagueName(match.league)}</span>
        <Saved match={match} />
      </div>

      <Link to={matchPath(match)} className="wp-teams">
        <span className="wp-team"><Crest team={home} /><span>{home.name}</span></span>
        <span className="wp-vs" aria-hidden="true">v</span>
        <span className="wp-team is-away"><span>{away.name}</span><Crest team={away} /></span>
      </Link>

      <Chances match={match} />
      <PickButtons match={match} now={now} />

      {reasoning && (
        <details className="wp-why" open={alone}>
          <summary className="wp-verdict">{reasoning.verdict}</summary>
          <ul>
            {reasoning.points.map((point) => <li key={point}>{point}</li>)}
          </ul>
        </details>
      )}

      <CardFoot match={match} />
    </article>
  );
}

/** How often the model is right: the real saved record (once there is one) and the test on past matches. */
function AccuracyStrip() {
  const { data: report } = useQuery({
    queryKey: ['accuracy', 'all'],
    queryFn: () => fetchModelAccuracy('all'),
    staleTime: 60 * 60 * 1000,
    retry: 1,
  });
  const { data: trackData } = useQuery({
    queryKey: ['accuracy', 'track-record'],
    queryFn: fetchTrackRecord,
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
  const overall = useMemo(() => summarizeAccuracy(report).overall, [report]);
  const record = useMemo(() => summarizeTrackRecord(trackData, 8), [trackData]);
  const hasRecord = record && record.scored > 0;

  return (
    <section className="wp-accuracy" aria-labelledby="wp-accuracy-h">
      <h2 id="wp-accuracy-h">How accurate is it?</h2>
      <div className="wp-tiles">
        <div className="wp-tile is-model">
          {hasRecord ? (
            <>
              <span className="wp-tile-value">{pct(record.hitRate)}</span>
              <span className="wp-tile-label">
                Right result in our real predictions: {record.correct} of {record.scored}, saved before kick-off
              </span>
            </>
          ) : (
            <>
              <span className="wp-tile-value is-text">Tracking from this week</span>
              <span className="wp-tile-label">
                Each week’s predictions are saved before kick-off, never changed, and checked after full time.
              </span>
            </>
          )}
        </div>
        {overall && (
          <>
            <div className="wp-tile">
              <span className="wp-tile-value">{pct(overall.hitRate)}</span>
              <span className="wp-tile-label">
                Right result in a test on {overall.matches.toLocaleString('en-GB')} past matches
              </span>
            </div>
            <div className="wp-tile">
              <span className="wp-tile-value">{pct(overall.homeRate)}</span>
              <span className="wp-tile-label">Always picking the home team, same matches</span>
            </div>
          </>
        )}
      </div>
      <p className="wp-note">
        Football is hard to call: a draw or an upset happens in about half of all matches, so a model that picks the
        right result around half the time is doing well. <Link to={paths.accuracy()}>How we measure accuracy</Link>
      </p>

      {hasRecord && record.recent.length > 0 && (
        <>
          <h3 className="wp-subhead">Latest results</h3>
          <ul className="wp-recent">
            {record.recent.map((m) => (
              <li key={m.id} className={m.correct ? 'is-right' : 'is-wrong'}>
                <span className="wp-recent-match">
                  {m.homeName} <strong>{m.score}</strong> {m.awayName}
                </span>
                <span className="wp-recent-pick">
                  We said {m.pickLabel}
                  {m.pickChance != null && ` (${pct(m.pickChance)})`}
                </span>
                <span className="wp-recent-verdict">{m.correct ? '✓ Right' : '✗ Wrong'}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export default function PredictionsPage() {
  useDocumentHead({ kind: 'static', page: 'predictions' });
  const [league, setLeague] = useState('all');

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['predictions', 'week'],
    queryFn: () => fetchWeekPredictions(7),
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  const matches = useMemo(() => data?.matches || [], [data]);
  const now = useNow();
  const weekRef = useRef(null);
  const picks = useBeatModel(matches, now);
  const leagues = useMemo(() => leagueOptions(matches), [matches]);
  const shown = useMemo(
    () => (league === 'all' ? matches : matches.filter((m) => m.league === league)),
    [matches, league],
  );
  // The week's biggest match, whatever league is chosen below it; left out of its day's list.
  const lead = useMemo(() => biggestMatch(matches, now), [matches, now]);
  const days = useMemo(() => groupByDay(shown.filter((m) => m !== lead)), [shown, lead]);
  const summary = useMemo(() => weekSummary(shown), [shown]);

  return (
    <main className="wp-page">
      <div className="wp-head">
        <PageHead
          title="This week’s predictions"
          sub="Our model’s chances for every match in Europe’s top five leagues and the Champions League over the next 7 days, and the reasons behind each one."
        />
      </div>

      {lead && <LeadPrediction key={lead.event_id} match={lead} now={now} foot={<CardFoot match={lead} saved />} />}

      <div className="wp-side">
      <BeatModel picks={picks} now={now} onStart={matches.length ? () => weekRef.current.scrollIntoView({ block: 'start' }) : undefined} />
      <AccuracyStrip />
      </div>

      <section ref={weekRef} className="wp-week" aria-labelledby="wp-week-h">
        <h2 id="wp-week-h" className="sr-only">Matches</h2>

        {isLoading ? (
          <div className="wp-state">
            <div className="analytics-skeleton-card" style={{ minHeight: 160, width: '100%' }} />
            <SlowServiceNote />
          </div>
        ) : isError ? (
          <div className="wp-state">
            <p>Couldn’t load this week’s predictions.</p>
            <button type="button" className="wp-retry" onClick={() => refetch()} disabled={isFetching}>
              {isFetching ? 'Trying…' : 'Try again'}
            </button>
          </div>
        ) : !matches.length ? (
          <div className="wp-state">
            <p>No matches in these leagues in the next 7 days (often an international break). Check back soon.</p>
          </div>
        ) : (
          <>
            {leagues.length > 1 && (
              <div className="wp-chips" role="group" aria-label="Filter by league">
                <button type="button" aria-pressed={league === 'all'} onClick={() => setLeague('all')}>
                  All <span>{matches.length}</span>
                </button>
                {leagues.map((l) => (
                  <button key={l.slug} type="button" aria-pressed={league === l.slug} onClick={() => setLeague(l.slug)}>
                    {l.name} <span>{l.count}</span>
                  </button>
                ))}
              </div>
            )}

            <p className="wp-summary">
              {summary.total} {summary.total === 1 ? 'match' : 'matches'} · {summary.clear} clear{' '}
              {summary.clear === 1 ? 'favourite' : 'favourites'} · {summary.close} too close to call
              {summary.strongest && (
                <>
                  {' '}· Surest pick: <strong>{pickLabel(summary.strongest)}</strong> (
                  {percents(summary.strongest.win_probability)[summary.strongest.pick]}%)
                </>
              )}
            </p>

            {days.map((day) => (
              <section key={day.key} className="wp-day" aria-labelledby={`wp-day-${day.key}`}>
                <h3 id={`wp-day-${day.key}`} className="wp-day-h">{day.label}</h3>
                <div className="wp-grid">
                  {day.matches.map((m) => <MatchCard key={m.event_id} match={m} now={now} alone={day.matches.length === 1} />)}
                </div>
              </section>
            ))}
          </>
        )}
      </section>

      <section className="wp-how" aria-labelledby="wp-how-h">
        <h2 id="wp-how-h">How these predictions work</h2>
        <p>
          The model rates every team’s attack and defence from its goals and shots. Recent
          matches count for more. It then adds each league’s home advantage. From those it works out how many goals each
          side should score, then the chance of every possible scoreline, which adds up to the chances of a home win, a
          draw and an away win. The reasons on each match come straight from those ratings.
        </p>
        <p>
          It only knows what happened in past matches. It doesn’t know about injuries, suspensions, rotation or a new manager,
          so treat it as a well-informed starting point, not a certainty. Once the line-ups are out, about an hour before kick-off, the
          Analytics tab on the match’s page lists key players who aren’t starting. The ratings are refitted every Tuesday.
        </p>
      </section>
    </main>
  );
}
