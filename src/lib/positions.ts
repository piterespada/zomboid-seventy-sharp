import { z } from 'zod';
export const MAX_BODY_BYTES = 128 * 1024;
export const TOKEN_SHA256 = '728cc6d91550a6dbabf00e5d0eb77a055c7b08d1542dbf0f07c086300ffb0a0f';
export const positionsSchema = z.object({ players: z.array(z.object({ name: z.string().min(1).max(64), x: z.number().finite(), y: z.number().finite(), z: z.number().int().safe() }).strict()).max(256) }).strict();
export type Player = z.infer<typeof positionsSchema>['players'][number];
export type PlayerSnapshot = { players: Player[]; received_at: string | null };
export function onlinePlayers(snapshot: PlayerSnapshot, now: number): Player[] {
  const receipt = snapshot.received_at ? Date.parse(snapshot.received_at) : NaN;
  return Number.isFinite(receipt) && now - receipt <= 15000 ? snapshot.players : [];
}
export async function verifyPositionToken(header: string | null, expected = TOKEN_SHA256): Promise<boolean> {
  const match = /^Bearer ([^\s]+)$/i.exec(header ?? '');
  if (!match?.[1] || match[1].length > 4096) return false;
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(match[1])));
  let difference = 0;
  for (let i = 0; i < bytes.length; i++) difference |= (bytes[i] ?? 0) ^ Number.parseInt(expected.slice(i * 2, i * 2 + 2), 16);
  return difference === 0;
}
export async function readPositionBody(request: Request): Promise<z.infer<typeof positionsSchema>> {
  const declared = request.headers.get('content-length');
  if (declared !== null && Number(declared) > MAX_BODY_BYTES) throw new RangeError('Solicitud demasiado grande.');
  if (!request.body) throw new Error('Se requiere un cuerpo JSON.');
  const reader = request.body.getReader(), chunks: Uint8Array[] = []; let total = 0;
  try {
    while (true) { const { done, value } = await reader.read(); if (done) break; total += value.byteLength; if (total > MAX_BODY_BYTES) { await reader.cancel(); throw new RangeError('Solicitud demasiado grande.'); } chunks.push(value); }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return positionsSchema.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
}
