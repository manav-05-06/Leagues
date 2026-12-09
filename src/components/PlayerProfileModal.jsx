import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeftRight, ExternalLink } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { usePlayerProfile } from '../hooks/useMatches';
import { fetchPlayerPhoto, fetchPhotoCredit } from '../api';
import { playerCard, birthYear, initials, wikiFileName } from '../ui/playerCard.js';
import { paths } from '../routes.js';
import { playerParam } from '../ui/playerCompare.js';
import Modal from './Modal';
import './PlayerProfileModal.css';

/**
 * Player card. ESPN rarely has soccer headshots, so the photo falls back to
 * Wikipedia, then to initials.
 */
export default function PlayerProfileModal({ playerId, teamId, leagueSlug, season, onClose }) {
  const { data, isLoading, error, refetch } = usePlayerProfile(playerId, teamId, leagueSlug, season);
  const card = useMemo(() => playerCard(data?.profile, data?.seasonStats, season), [data, season]);

  return (
    <Modal
      isOpen
      onClose={onClose}
      className="pc"
      overlayStyle={{ zIndex: 1100 }}
      title={card?.name ? `${card.name}: player card` : 'Player card'}
    >
      {isLoading && (
        <div className="pc-loading" aria-busy="true">
          <span className="sr-only">Loading player…</span>
          <div className="pc-skel pc-skel-photo" />
          <div className="pc-skel" />
          <div className="pc-skel pc-skel-short" />
        </div>
      )}
      {!isLoading && (error || !card) && (
        <div className="pc-empty">
          <p>Couldn&apos;t load this player.</p>
          <button type="button" className="pc-btn" onClick={() => refetch()}>Try again</button>
        </div>
      )}
      {!isLoading && card && <PlayerCard card={card} year={birthYear(data?.profile)} leagueSlug={leagueSlug} onClose={onClose} />}
    </Modal>
  );
}

/**
 * The card itself; also the body of the player page (asPage: the name is the
 * page's h1 and there is no link to the page).
 */
export function PlayerCard({ card, year, leagueSlug, onClose, asPage = false }) {
  const { pathname } = useLocation();
  const compareTo = paths.compare(playerParam({ id: card.id, teamId: card.team?.id, leagueSlug }));
  const Heading = asPage ? 'h1' : 'h2';
  const [espnFailed, setEspnFailed] = useState(false);
  const [wikiFailed, setWikiFailed] = useState(false);
  const needWiki = !card.photo || espnFailed;
  const { data: wikiPhoto } = useQuery({
    queryKey: ['playerPhoto', card.name, year],
    queryFn: () => fetchPlayerPhoto(card.name, year),
    enabled: needWiki && Boolean(card.name),
    staleTime: Infinity,
    gcTime: 24 * 60 * 60 * 1000,
    retry: 1,
  });
  const photo = !needWiki ? card.photo : (!wikiFailed && wikiPhoto) || '';
  // Wikipedia photos need a credit (author and licence).
  const wikiFile = photo && photo === wikiPhoto ? wikiFileName(photo) : '';
  const { data: credit } = useQuery({
    queryKey: ['photoCredit', wikiFile],
    queryFn: () => fetchPhotoCredit(photo),
    enabled: Boolean(wikiFile),
    staleTime: Infinity,
    gcTime: 24 * 60 * 60 * 1000,
    retry: 1,
  });


  return (
    <article className="pc-card">
      <header className="pc-head">
        <div className="pc-photo">
          {photo ? (
            <img
              src={photo}
              alt=""
              onError={() => (needWiki ? setWikiFailed(true) : setEspnFailed(true))}
            />
          ) : (
            <span className="pc-initials" aria-hidden="true">{initials(card.name)}</span>
          )}
          {card.jersey && <span className="pc-number" aria-label={`Shirt number ${card.jersey}`}>{card.jersey}</span>}
        </div>

        <div className="pc-id">
          {card.first && card.last && card.first !== card.last ? (
            <Heading className="pc-name">
              <span className="pc-first">{card.first}</span>
              <span className="pc-last">{card.last}</span>
            </Heading>
          ) : (
            <Heading className="pc-name"><span className="pc-last">{card.name}</span></Heading>
          )}
          <p className="pc-role">
            {card.posShort && <span className="pc-pos">{card.posShort}</span>}
            {card.position}
          </p>
          {card.team && (
            <Link className="pc-club" to={paths.team({ id: card.team.id, name: card.team.name })} onClick={onClose}>
              {card.team.logo && <img src={card.team.logo} alt="" width="20" height="20" />}
              {card.team.name}
            </Link>
          )}
        </div>
      </header>

      {wikiFile && <PhotoCredit credit={credit} file={wikiFile} />}

      <dl className="pc-facts">
        {card.nationality && (
          <div>
            <dt>Nationality</dt>
            <dd>
              {card.flag && <img src={card.flag} alt="" width="18" height="12" className="pc-flag" />}
              {card.nationality}
            </dd>
          </div>
        )}
        {card.age && <div><dt>Age</dt><dd>{card.age}</dd></div>}
        {card.height && <div><dt>Height</dt><dd>{card.height}</dd></div>}
      </dl>

      <section className="pc-stats" aria-labelledby="pc-stats-h">
        <h3 id="pc-stats-h" className="pc-h">{card.statsTitle}</h3>
        {card.stats.length > 0 ? (
          <dl className="pc-stat-grid">
            {card.stats.map((s) => (
              <div key={s.label} className="pc-stat">
                <dd>{s.value}</dd>
                <dt>{s.label}</dt>
              </div>
            ))}
          </dl>
        ) : (
          <p className="pc-note">No stats from ESPN for this season yet.</p>
        )}
      </section>

      {card.id && (
        <div className="pc-actions">
          {pathname !== '/players/compare' && (
            <Link className="pc-compare" to={compareTo} onClick={onClose}>
              <ArrowLeftRight size={16} aria-hidden="true" /> Compare
            </Link>
          )}
          {!asPage && (
            <Link className="pc-compare" to={paths.player(card)} onClick={onClose}>
              <ExternalLink size={16} aria-hidden="true" /> Player page
            </Link>
          )}
        </div>
      )}
    </article>
  );
}

/** "Photo: Author, CC BY-SA 4.0, via Wikimedia Commons", as the photo's licence asks. */
function PhotoCredit({ credit, file }) {
  const fileUrl = credit?.fileUrl || `https://en.wikipedia.org/wiki/File:${encodeURIComponent(file)}`;
  return (
    <p className="pc-photo-credit">
      Photo:{' '}
      <a href={fileUrl} target="_blank" rel="noopener noreferrer">{credit?.author || 'Wikipedia'}</a>
      {credit?.license && (
        <>
          ,{' '}
          {credit.licenseUrl
            ? <a href={credit.licenseUrl} target="_blank" rel="noopener noreferrer">{credit.license}</a>
            : credit.license}
        </>
      )}
      , via Wikimedia Commons
    </p>
  );
}
