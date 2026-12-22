// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_BODY_BYTES, TOKEN_SHA256, onlinePlayers, positionsSchema, readPositionBody, verifyPositionToken } from '@/lib/positions';
import { handlePositionsGet, handlePositionsPost } from '@/lib/positions-handler.server';
const storage = vi.hoisted(() => ({ replaceSnapshot: vi.fn(async () => '2026-12-22T07:00:00.000Z'), getPlayerSnapshot: vi.fn(async () => ({ players: [], received_at: null })) }));
vi.mock('@/lib/positions.server', () => storage);
const player = { name: '<img src=x onerror=alert(1)>', x: 1234.5, y: 5678.5, z: 2 };
const request = (body: unknown, headers: Record<string,string> = {}) => new Request('http://localhost/api/public/positions', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });
describe('Player validation', () => {
  it('accepts text names and numeric tile coordinates with integer floors', () => { expect(positionsSchema.parse({ players: [player] }).players).toEqual([player]); });
  it('accepts at most 256 players', () => { expect(positionsSchema.safeParse({ players: Array(256).fill(player) }).success).toBe(true); expect(positionsSchema.safeParse({ players: Array(257).fill(player) }).success).toBe(false); });
  it('accepts names up to 64 characters', () => { expect(positionsSchema.safeParse({ players: [{ ...player, name: 'x'.repeat(64) }] }).success).toBe(true); expect(positionsSchema.safeParse({ players: [{ ...player, name: 'x'.repeat(65) }] }).success).toBe(false); });
  it('rejects nonfinite coordinates and fractional floors', () => { for (const changes of [{ x: Infinity }, { y: NaN }, { z: 1.5 }]) expect(positionsSchema.safeParse({ players: [{ ...player, ...changes }] }).success).toBe(false); });
  it('bounds both declared and streamed request bytes', async () => {
    await expect(readPositionBody(request({ players: [] }, { 'content-length': String(MAX_BODY_BYTES + 1) }))).rejects.toThrow(RangeError);
    await expect(readPositionBody(request(' '.repeat(MAX_BODY_BYTES + 1)))).rejects.toThrow(RangeError);
  });
  it('marks the complete snapshot offline only after 15 seconds', () => {
    const snapshot = { players: [player], received_at: '2026-12-22T07:00:00Z' }, receipt = Date.parse(snapshot.received_at);
    expect(onlinePlayers(snapshot, receipt + 15000)).toEqual([player]);
    expect(onlinePlayers(snapshot, receipt + 15001)).toEqual([]);
    expect(onlinePlayers({ ...snapshot, received_at: null }, receipt)).toEqual([]);
  });
});
describe('Token and endpoint', () => {
  it('matches SHA-256 hex, not the token text, and rejects other bearer credentials', async () => {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('unit-test-only')));
    const expected = Array.from(digest, b => b.toString(16).padStart(2,'0')).join('');
    expect(await verifyPositionToken('Bearer unit-test-only', expected)).toBe(true);
    expect(await verifyPositionToken('Bearer different', expected)).toBe(false);
    expect(await verifyPositionToken(`Bearer ${TOKEN_SHA256}`)).toBe(false);
    expect(await verifyPositionToken(null)).toBe(false);
    expect(await verifyPositionToken('Basic unit-test-only', expected)).toBe(false);
  });
  it('rejects unauthorized POST before reading or writing', async () => {
    expect((await handlePositionsPost(request({ players: [player] }))).status).toBe(401);
    expect((await handlePositionsPost(request('invalid', { Authorization: 'Bearer invalid' }))).status).toBe(401);
    expect(storage.replaceSnapshot).not.toHaveBeenCalled();
  });
  it('replaces snapshots including an empty snapshot after verification', async () => {
    vi.spyOn(crypto.subtle, 'digest').mockResolvedValue(Uint8Array.from(TOKEN_SHA256.match(/../g) ?? [], hex => parseInt(hex,16)).buffer);
    expect((await handlePositionsPost(request({ players: [player] }, { Authorization: 'Bearer unit-test-only' }))).status).toBe(200);
    expect(storage.replaceSnapshot).toHaveBeenLastCalledWith([player]);
    expect((await handlePositionsPost(request({ players: [] }, { Authorization: 'Bearer unit-test-only' }))).status).toBe(200);
    expect(storage.replaceSnapshot).toHaveBeenLastCalledWith([]);
  });
  it('rejects invalid and oversized verified bodies without writing', async () => {
    vi.spyOn(crypto.subtle, 'digest').mockResolvedValue(Uint8Array.from(TOKEN_SHA256.match(/../g) ?? [], hex => parseInt(hex,16)).buffer);
    expect((await handlePositionsPost(request({ players: [{ ...player, z: 1.5 }] }, { Authorization: 'Bearer unit-test-only' }))).status).toBe(400);
    expect((await handlePositionsPost(request(' '.repeat(MAX_BODY_BYTES + 1), { Authorization: 'Bearer unit-test-only' }))).status).toBe(413);
    expect(storage.replaceSnapshot).not.toHaveBeenCalled();
  });
  it('public GET returns the snapshot without caching', async () => { const response = await handlePositionsGet(); expect(response.status).toBe(200); expect(response.headers.get('Cache-Control')).toBe('no-store'); expect(await response.json()).toEqual({ players: [], received_at: null }); });
});
