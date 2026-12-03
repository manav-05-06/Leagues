import { useEffect, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ClipboardList, ListOrdered } from 'lucide-react';
import { fetchFullTeamDetails } from '../api.js';
import { teamFromEspn } from '../seo/normalize.js';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import { paths, slugify } from '../routes.js';
import { useAppStore } from '../store.js';
import { kitBackground } from '../ui/kitColors.js';
import { teamSchedule, squadByPosition } from '../ui/teamPage.js';
import './TeamPage.css';

const OUTCOME = { W: 'Win', D: 'Draw', L: 'Loss' };

function day(date) {
  return new Date(date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
function time(date) {
  return new Date(date).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export default function TeamPage({ onPlayerSelect }) {
  const { id, slug } = useParams();
  const navigate = useNavigate();
  const setTacticsSeed = useAppStore((s) => s.setTacticsSeed);

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['team-page', id],
    queryFn: () => fetchFullTeamDetails(id),
    staleTime: 60 * 60 * 1000,
    enabled: Boolean(id),
  });

  const normalized = useMemo(() => (data?.team ? teamFromEspn(data.team, data.schedule) : null), [data]);
  useDocumentHead(normalized);

  const schedule = useMemo(() => teamSchedule(data?.schedule?.events, id), [data, id]);
  const groups = useMemo(() => squadByPosition(data?.squad), [data]);

  // Canonical slug redirect if the slug doesn't match
  useEffect(() => {
    if (normalized?.name) {
      const canonicalSlug = slugify(normalized.name);
      if (canonicalSlug && slug !== canonicalSlug) {
        navigate(paths.team({ id, name: normalized.name }), { replace: true });
      }
    }
  }, [normalized, id, slug, navigate]);

  if (isLoading) {
    return (
      <div className="tp" aria-busy="true">
        <span className="sr-only">Loading team…</span>
        <div className="tp-skel tp-skel-head" />
        <div className="tp-skel" />
        <div className="tp-skel" />
      </div>
    );
  }

  if (isError || !data?.team) {
    return (
      <div className="tp tp-empty">
        <h1 className="tp-empty-h">{isError ? 'Couldn’t load this team' : 'Team not found'}</h1>
        <p>{isError ? 'Check your connection and try again.' : 'ESPN has no team with this link.'}</p>
        <div className="tp-actions">
          {isError && (
            <button type="button" className="tp-btn" onClick={() => refetch()} disabled={isFetching}>
              {isFetching ? 'Trying…' : 'Try again'}
            </button>
          )}
          <Link to={paths.home()} className="tp-btn">Back to matches</Link>
        </div>
      </div>
    );
  }

  const team = data.team;
  const logo = team.logos?.[0]?.href || team.logo;
  const leagueSlug = data.leagueSlug;
  const kit = kitBackground(team.color);
  const squadCount = groups.reduce((n, g) => n + g.players.length, 0);

  const openTactics = () => {
    setTacticsSeed({
      league: leagueSlug,
      home: { id: team.id, name: team.displayName, logo, color: team.color },
      away: { id: '', name: 'Opponent' },
    });
    navigate(paths.tactics());
  };

  const matchLink = (m) => paths.match({ id: m.id, home: m.homeTeam, away: m.awayTeam });
  const fixtures = [schedule.live, ...schedule.upcoming].filter(Boolean);

  return (
    <div className="tp" style={{ '--kit': kit }}>
      <header className="tp-head">
        <div className="tp-crest">
          {logo ? <img src={logo} alt="" width="80" height="80" /> : <span aria-hidden="true">{team.abbreviation}</span>}
        </div>
        <div className="tp-id">
          <h1 className="tp-name">{team.displayName}</h1>
          {team.standingSummary && <p className="tp-standing">{team.standingSummary}</p>}
        </div>
        <nav className="tp-actions" aria-label="More for this team">
          <Link to={paths.league(leagueSlug)} className="tp-btn">
            <CalendarDays size={16} aria-hidden="true" /> League fixtures
          </Link>
          <Link to={paths.table(leagueSlug)} className="tp-btn">
            <ListOrdered size={16} aria-hidden="true" /> Table
          </Link>
          <button type="button" className="tp-btn" onClick={openTactics}>
            <ClipboardList size={16} aria-hidden="true" /> Tactics board
          </button>
        </nav>
      </header>

      <div className="tp-grid">
        <section className="tp-section" aria-labelledby="tp-next">
          <h2 id="tp-next" className="tp-h">Next matches</h2>
          {fixtures.length ? (
            <ul className="tp-list">
              {fixtures.map((m) => (
                <li key={m.id}>
                  <Link to={matchLink(m)} className="tp-row">
                    <span className="tp-when">
                      {m.state === 'in' ? (
                        <span className="tp-live"><span className="tp-live-dot" aria-hidden="true" />Live</span>
                      ) : (
                        <>
                          <span>{day(m.date)}</span>
                          <span className="tp-sub">{time(m.date)}</span>
                        </>
                      )}
                    </span>
                    <Opponent m={m} />
                    <span className="tp-tag" title={m.home ? 'Home' : 'Away'}>{m.home ? 'H' : 'A'}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tp-note">No fixtures scheduled yet.</p>
          )}
        </section>

        <section className="tp-section" aria-labelledby="tp-form">
          <div className="tp-h-row">
            <h2 id="tp-form" className="tp-h">Recent results</h2>
            {schedule.results.length > 0 && (
              <span className="tp-form" aria-label={`Form, newest first: ${schedule.results.map((m) => OUTCOME[m.outcome]).join(', ')}`}>
                {schedule.results.map((m) => (
                  <span key={m.id} className={`tp-chip is-${m.outcome}`} aria-hidden="true">{m.outcome}</span>
                ))}
              </span>
            )}
          </div>
          {schedule.results.length ? (
            <ul className="tp-list">
              {schedule.results.map((m) => (
                <li key={m.id}>
                  <Link to={matchLink(m)} className="tp-row">
                    <span className="tp-when">
                      <span>{day(m.date)}</span>
                      <span className="tp-sub">{m.home ? 'Home' : 'Away'}</span>
                    </span>
                    <Opponent m={m} />
                    <span className={`tp-score is-${m.outcome}`} title={OUTCOME[m.outcome]}>
                      {m.gf}–{m.ga}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tp-note">No results yet this season.</p>
          )}
        </section>
      </div>

      <section className="tp-section" aria-labelledby="tp-squad">
        <div className="tp-h-row">
          <h2 id="tp-squad" className="tp-h">Squad</h2>
          {squadCount > 0 && <span className="tp-sub">{squadCount} players · tap a player for their card</span>}
        </div>
        {groups.length ? (
          groups.map((g) => (
            <div key={g.key} className="tp-group">
              <h3 className="tp-group-h">{g.label}</h3>
              <ul className="tp-squad">
                {g.players.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className="tp-player"
                      onClick={() => onPlayerSelect?.({ id: p.id, teamId: team.id, leagueSlug })}
                    >
                      <span className="tp-num">{p.jersey || '–'}</span>
                      <span className="tp-player-name">
                        {p.name}
                        {p.injured && <span className="tp-injured" title="Injured">Injured</span>}
                      </span>
                      <span className="tp-player-meta">
                        {p.flag && <img src={p.flag} alt={p.nationality} title={p.nationality} width="18" height="12" loading="lazy" />}
                        {p.age && <span title="Age">{p.age}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))
        ) : (
          <p className="tp-note">ESPN has no squad list for this team.</p>
        )}
      </section>
    </div>
  );
}

function Opponent({ m }) {
  return (
    <span className="tp-opp">
      {m.opponent.logo ? (
        <img src={m.opponent.logo} alt="" width="24" height="24" loading="lazy" />
      ) : (
        <span className="tp-opp-blank" aria-hidden="true" />
      )}
      <span className="tp-opp-text">
        <span className="tp-opp-name">{m.home ? '' : 'at '}{m.opponent.name}</span>
        {m.competition && <span className="tp-sub">{m.competition}</span>}
      </span>
    </span>
  );
}
