import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchPlayerPhoto } from '../api';
import { initials } from '../ui/playerCard.js';
import './PlayerPhoto.css';

/**
 * A player's photo: ESPN's when given, else Wikipedia's (looked up by name,
 * cached), else initials. Shares the cache with the player card.
 * lookup={false}: show src or initials only (a list that looks its photos up
 * in one batch, see usePlayerPhotos).
 */
export default function PlayerPhoto({ name, src, year, className = '', size = 48, lookup = true }) {
  const [srcFailed, setSrcFailed] = useState(false);
  const [wikiFailed, setWikiFailed] = useState(false);
  const needWiki = !src || srcFailed;
  const { data: wiki } = useQuery({
    queryKey: ['playerPhoto', name, year ?? null],
    queryFn: () => fetchPlayerPhoto(name, year),
    enabled: lookup && needWiki && Boolean(name),
    staleTime: Infinity,
    gcTime: 24 * 60 * 60 * 1000,
    retry: 1,
  });
  const photo = !needWiki ? src : (lookup && !wikiFailed && wiki) || '';

  return (
    <span className={`player-photo ${className}`} style={{ width: size, height: size }}>
      {photo ? (
        <img
          src={photo}
          alt=""
          loading="lazy"
          onError={() => (needWiki ? setWikiFailed(true) : setSrcFailed(true))}
        />
      ) : (
        <span aria-hidden="true">{initials(name)}</span>
      )}
    </span>
  );
}
