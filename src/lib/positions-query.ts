import { queryOptions } from '@tanstack/react-query';
import { readInitialSnapshot } from './positions.functions';
import { type PlayerSnapshot, positionsSchema } from './positions';
export const snapshotQuery = queryOptions({
  queryKey: ['player-snapshot'],
  queryFn: async (): Promise<PlayerSnapshot> => {
    if (typeof window === 'undefined') return readInitialSnapshot();
    const response = await fetch('/api/public/positions', { cache: 'no-store' });
    if (!response.ok) throw new Error('No se pudo consultar la conexión.');
    const data = await response.json() as PlayerSnapshot;
    const { players } = positionsSchema.parse({ players: data.players });
    return { players, received_at: typeof data.received_at === 'string' ? data.received_at : null };
  },
  retry: false,
  staleTime: 0,
  refetchInterval: 3000,
});
