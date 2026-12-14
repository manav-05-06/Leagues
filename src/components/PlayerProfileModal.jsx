import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeftRight, ExternalLink } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { usePlayerProfile } from '../hooks/useMatches';
import { fetchPlayerPhoto, fetchPhotoCredit } from '../api';
import { playerCard, birthYear, initials, wikiFileName } from '../ui/playerCard.js';
import { paths } from '../routes.js';
import { playerParam } from '../ui/playerCompare.js';
import { recentEntry } from '../ui/playerSearch.js';
import { useAppStore } from '../store.js';
import Modal from './Modal';
import PlayerStats from './PlayerStats';
import FollowPlayerButton from './player/FollowPlayerButton.jsx';
import ShareButton from './ShareButton.jsx';
import { playerShareText } from '../ui/share.js';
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
      {!isLoading && card && <PlayerCard key={card.id} card={card} year={birthYear(data?.profile)} leagueSlug={leagueSlug} season={season} onClose={onClose} />}
    </Modal>
  );
}

/**
 * The card itself; also the body of the player page (asPage: the name is the
 * page's h1, there is no link to the page, and it is laid out in two columns:
 * who they are and `side`, then the numbers and `children`).
 * @param season the season being browsed: the stats open on it when the player has it
 */
export function PlayerCard({ card, year, leagueSlug, season = null, onClose, asPage = false, side = null, children = null }) {
  const { pathname } = useLocation();
  // Retired players open on their all-time numbers.
  const [view, setView] = useState(card.retired ? 'career' : 'season');
  const [pickedSeason, setPickedSeason] = useState(null);
  // Remembered for the players page's "Recently viewed".
  const addRecentPlayer = useAppStore((s) => s.addRecentPlayer);
  const recent = recentEntry(card, leagueSlug);
  const recentKey = JSON.stringify(recent);
  useEffect(() => { addRecentPlayer(JSON.parse(recentKey)); }, [addRecentPlayer, recentKey]);
  const compareTo = paths.compare(
    playerParam({ id: card.id, teamId: card.team?.id, leagueSlug }),
    null,
    { view, as: view === 'season' ? pickedSeason : null },
  );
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

  const identity = (
    <>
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
            {card.retired && <span className="pc-retired">Retired</span>}
          </p>
          {card.team && (
            <Link className="pc-club" to={paths.team({ id: card.team.id, name: card.team.name })} onClick={onClose}>
              {card.retired && <span className="pc-club-k">Last club</span>}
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
    </>
  );
  const numbers = (
    <PlayerStats
      card={card}
      view={view}
      onView={setView}
      season={pickedSeason}
      onSeason={setPickedSeason}
      preferSeason={season}
    />
  );
  const actions = card.id && (
    <div className="pc-actions">
      <FollowPlayerButton player={recent} className="pc-compare pc-follow" />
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
      <ShareButton className="pc-compare pc-share" what="player" iconOnly={!asPage} label={asPage ? 'Share' : 'Share player'} path={paths.player(card)} title={card.name} text={playerShareText(card)} />
    </div>
  );

  if (asPage) {
    return (
      <article className="pp-cols">
        <div className="pp-col">
          <div className="pp-card">{identity}{actions}</div>
          {side}
        </div>
        <div className="pp-col">
          <div className="pp-card">{numbers}</div>
          {children}
        </div>
      </article>
    );
  }
  return <article className="pc-card">{identity}{numbers}{actions}</article>;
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
