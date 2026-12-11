import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchPlayerPhotos, photoKey } from '../api';

const DAY = 24 * 60 * 60 * 1000;

/**
 * Photos for a list of players ({ name, born?, photo? }): ESPN's headshot
 * when there is one, else Wikipedia's, looked up in batches (see
 * fetchPlayerPhotos). Each answer also fills the cache PlayerPhoto and the
 * player card read (['playerPhoto', name, born]), so a card opened from the
 * list shows its photo at once and nothing is looked up twice.
 * @returns {{ photoFor: (p) => string, isLoading: boolean }}
 */
export function usePlayerPhotos(players, { enabled = true } = {}) {
  const client = useQueryClient();
  const want = useMemo(() => (players || []).filter((p) => p?.name && !p.photo), [players]);
  const keys = useMemo(() => [...new Set(want.map(photoKey))].sort(), [want]);

  const q = useQuery({
    queryKey: ['playerPhotos', keys],
    queryFn: async () => {
      const cached = {};
      const todo = [];
      for (const p of want) {
        const hit = client.getQueryData(['playerPhoto', p.name, p.born ?? null]);
        if (hit !== undefined) cached[photoKey(p)] = hit;
        else todo.push(p);
      }
      const found = todo.length ? await fetchPlayerPhotos(todo) : {};
      for (const p of todo) {
        client.setQueryData(['playerPhoto', p.name, p.born ?? null], found[photoKey(p)] || '', { updatedAt: Date.now() });
      }
      return { ...cached, ...found };
    },
    enabled: Boolean(enabled && keys.length),
    staleTime: Infinity,
    gcTime: DAY,
    retry: 1,
  });

  const map = q.data;
  return {
    photoFor: (p) => p?.photo || map?.[photoKey(p)] || '',
    isLoading: q.isLoading,
  };
}
