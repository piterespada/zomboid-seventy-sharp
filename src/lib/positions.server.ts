import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import type { Player, PlayerSnapshot } from './positions';
export async function getPlayerSnapshot(): Promise<PlayerSnapshot> {
  const key = process.env['SUPABASE_PUBLISHABLE_KEY'] ?? process.env['SUPABASE_ANON_KEY'];
  const url = process.env['SUPABASE_URL'];
  if (!key || !url) throw new Error('Public database connection is unavailable');
  const client = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => { const headers = new Headers(init?.headers); if (key.startsWith('sb_') && headers.get('Authorization') === `Bearer ${key}`) headers.delete('Authorization'); headers.set('apikey', key); return fetch(input, { ...init, headers }); } },
  });
  const { data, error } = await client.from('player_snapshots').select('players, received_at').eq('id', true).maybeSingle();
  if (error) throw error;
  return { players: (data?.players ?? []) as Player[], received_at: data?.received_at ?? null };
}
export async function replaceSnapshot(players: Player[]): Promise<string> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await supabaseAdmin.rpc('replace_player_snapshot', { new_players: players });
  if (error) throw error;
  return data;
}
