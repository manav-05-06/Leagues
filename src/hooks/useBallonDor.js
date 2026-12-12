import { useQuery } from '@tanstack/react-query';

/** Every Ballon d'Or ranking (see ui/ballonDor.js). A file of its own, downloaded when first needed. */
export function useBallonDor() {
  return useQuery({
    queryKey: ['ballonDor'],
    queryFn: () => import('../data/ballonDor.js').then((m) => m.default),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 1,
  });
}
