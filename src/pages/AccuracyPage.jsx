import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchModelAccuracy, fetchTrackRecord } from '../analyticsApi';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import { paths } from '../routes.js';
import { summarizeAccuracy, summarizeTrackRecord, pct, binLabel, formatDay } from '../ui/accuracy.js';
import SlowServiceNote from '../components/SlowServiceNote';
import './AccuracyPage.css';

/**
 * Predictions saved before kick-off by the weekly refresh, scored after full time.
 * Hidden until the first prediction has been saved (or if the API is unreachable:
 * the backtest section below already explains that case).
 */
function TrackRecord() {
  const { data } = useQuery({
    queryKey: ['accuracy', 'track-record'],
    queryFn: fetchTrackRecord,
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
  const record = useMemo(() => summarizeTrackRecord(data), [data]);
  if (!record) return null;

  return (
    <section aria-labelledby="accuracy-record">
      <h2 id="accuracy-record">Our real predictions</h2>
      <p>
        Every week, before the matches are played, we save the model’s chances for each upcoming match. A saved
        prediction is never changed. After full time we check whether the result it rated most likely happened.
      </p>

      {record.scored === 0 ? (
        <p className="accuracy-note">
          We started saving predictions on {formatDay(record.since)}. {record.awaiting.toLocaleString('en-GB')}{' '}
          {record.awaiting === 1 ? 'match is' : 'matches are'} waiting to be played; the first results appear here
          after the next weekly update.
        </p>
      ) : (
        <>
          <div className="accuracy-tiles is-two">
            <div className="accuracy-tile is-model">
              <span className="accuracy-tile-value">{pct(record.hitRate)}</span>
              <span className="accuracy-tile-label">
                Right result: {record.correct.toLocaleString('en-GB')} of {record.scored.toLocaleString('en-GB')}
              </span>
            </div>
            <div className="accuracy-tile">
              <span className="accuracy-tile-value">{pct(record.homeRate)}</span>
              <span className="accuracy-tile-label">Always picking the home team, same matches</span>
            </div>
          </div>
          <p className="accuracy-note">
            Since {formatDay(record.since)}.
            {record.awaiting > 0 &&
              ` ${record.awaiting.toLocaleString('en-GB')} more saved ${record.awaiting === 1 ? 'prediction is' : 'predictions are'} waiting for a result.`}
            {record.scored < 100 && ' Early days: a few weeks of matches can swing these numbers a lot.'}
          </p>

          <h3 className="accuracy-subhead">Latest results</h3>
          <ul className="accuracy-recent">
            {record.recent.map((m) => (
              <li key={m.id} className={m.correct ? 'is-right' : 'is-wrong'}>
                <span className="accuracy-recent-meta">
                  {m.day} · {m.league}
                </span>
                <span className="accuracy-recent-match">
                  {m.homeName} <strong>{m.score}</strong> {m.awayName}
                </span>
                <span className="accuracy-recent-pick">
                  We said {m.pickLabel}
                  {m.pickChance != null && ` (${pct(m.pickChance)})`}
                </span>
                <span className="accuracy-recent-verdict">{m.correct ? '✓ Right' : '✗ Wrong'}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export default function AccuracyPage() {
  useDocumentHead({ kind: 'static', page: 'accuracy' });

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['accuracy', 'all'],
    queryFn: () => fetchModelAccuracy('all'),
    staleTime: 60 * 60 * 1000, // the report changes once a week
    retry: 1,
  });

  const { leagues, overall, calibration } = useMemo(() => summarizeAccuracy(data), [data]);
  const cupSample = leagues.find((l) => l.slug === 'uefa.champions');

  return (
    <article className="accuracy-page">
      <header>
        <h1>How accurate are our predictions?</h1>
        <p className="accuracy-lead">
          Before each match in Europe’s top five leagues and the Champions League we give a chance of a home win,
          a draw and an away win. Here is how those chances have held up: on real predictions saved before
          kick-off, and on a test over thousands of past matches.
        </p>
      </header>

      <TrackRecord />

      {isLoading ? (
        <div className="accuracy-state">
          <div className="replay-spinner" />
          <p>Loading the latest test results…</p>
          <SlowServiceNote />
        </div>
      ) : isError || !overall ? (
        <div className="accuracy-state">
          <p>The test results couldn’t be loaded right now.</p>
          <button type="button" className="accuracy-retry" onClick={() => refetch()} disabled={isFetching}>
            {isFetching ? 'Trying…' : 'Try again'}
          </button>
        </div>
      ) : (
        <>
          <section aria-labelledby="accuracy-headline">
            <h2 id="accuracy-headline">Tested on past matches</h2>
            <p>
              For a bigger sample straight away, we asked the model to predict thousands of past matches it had
              never seen, then compared its picks with what actually happened.
            </p>
            <div className="accuracy-tiles">
              <div className="accuracy-tile is-model">
                <span className="accuracy-tile-value">{pct(overall.hitRate)}</span>
                <span className="accuracy-tile-label">Our model picked the right result</span>
              </div>
              <div className="accuracy-tile">
                <span className="accuracy-tile-value">{pct(overall.homeRate)}</span>
                <span className="accuracy-tile-label">Always picking the home team</span>
              </div>
              <div className="accuracy-tile">
                <span className="accuracy-tile-value">33%</span>
                <span className="accuracy-tile-label">Picking at random</span>
              </div>
            </div>
            <p className="accuracy-note">
              Based on {overall.matches.toLocaleString('en-GB')} matches
              {overall.from && overall.to && ` played between ${formatDay(overall.from)} and ${formatDay(overall.to)}`}.
              A “pick” is whichever result the model gave the highest chance.
            </p>
          </section>

          <section aria-labelledby="accuracy-leagues">
            <h2 id="accuracy-leagues">League by league</h2>
            <div className="accuracy-table-wrap">
              <table className="accuracy-table">
                <thead>
                  <tr>
                    <th scope="col">League</th>
                    <th scope="col">Matches tested</th>
                    <th scope="col">Our model</th>
                    <th scope="col">Always home team</th>
                  </tr>
                </thead>
                <tbody>
                  {leagues.map((l) => (
                    <tr key={l.slug}>
                      <th scope="row">
                        <Link to={paths.league(l.slug)}>{l.name}</Link>
                      </th>
                      <td>{l.matches.toLocaleString('en-GB')}</td>
                      <td>
                        <span className="accuracy-bar" aria-hidden="true">
                          <span style={{ width: `${l.hitRate * 100}%` }} />
                        </span>
                        <strong>{pct(l.hitRate)}</strong>
                      </td>
                      <td>{pct(l.homeRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {calibration.length > 0 && (
            <section aria-labelledby="accuracy-calibration">
              <h2 id="accuracy-calibration">Do the percentages mean what they say?</h2>
              <p>
                Picking the right result is only half of it. If we give a team a 70% chance, they should win about
                7 times in 10. Here is how often the home team actually won, grouped by the chance we gave them.
              </p>
              <ul className="accuracy-calibration">
                {calibration.map((b) => (
                  <li key={b.bin}>
                    <span className="accuracy-cal-label">
                      We said <strong>{binLabel(b.bin)}</strong>
                    </span>
                    <span className="accuracy-cal-track" aria-hidden="true">
                      <span className="accuracy-cal-fill" style={{ width: `${b.observed * 100}%` }} />
                      <span className="accuracy-cal-mark" style={{ left: `${b.predicted * 100}%` }} />
                    </span>
                    <span className="accuracy-cal-result">
                      Won <strong>{pct(b.observed)}</strong>
                      <span className="accuracy-cal-count"> of {b.matches.toLocaleString('en-GB')}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="accuracy-note">
                The bar shows how often the home team won. The white line marks the average chance we gave them.
                The closer the two are, the more you can take our percentages at face value.
              </p>
            </section>
          )}

          <section aria-labelledby="accuracy-method">
            <h2 id="accuracy-method">How we test it</h2>
            <ul>
              <li>
                We replay past seasons week by week. Every Tuesday the model’s team ratings are worked out again
                from the results so far, then used to predict that week’s matches. That is exactly how the
                predictions on this site are made, so the model never sees a result before predicting it.
              </li>
              <li>
                A quarter of each team’s rating comes from its shots and shots on target, and the rest from goals.
                Goals involve a lot of luck, and shots help show how well a team really played. On past matches this
                made our percentages closer to what happened, though overall it didn’t pick more winners.
              </li>
              <li>
                The test runs again every week with the latest results, so these numbers stay current.
              </li>
              <li>
                The first matches in our records are only used to get the ratings started, and a match is left out
                if one of the teams has no rating yet, such as a newly promoted side’s first game.
              </li>
              {cupSample && (
                <li>
                  The Champions League has far fewer matches than a league season, so its test covers only{' '}
                  {cupSample.matches.toLocaleString('en-GB')} matches and its numbers are less certain than the
                  leagues’.
                </li>
              )}
              <li>
                Football has three possible results and plenty of upsets, so no model gets close to 100%.
                Our predictions are for fun and interest, not betting advice.
              </li>
            </ul>
          </section>
        </>
      )}

      <p className="accuracy-back">
        <Link to={paths.about()}>How our expected goals and win chances work</Link>
      </p>
    </article>
  );
}
