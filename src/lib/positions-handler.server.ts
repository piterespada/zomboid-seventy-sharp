import { readPositionBody, verifyPositionToken } from './positions';
export async function handlePositionsGet(): Promise<Response> {
  try { const { getPlayerSnapshot } = await import('./positions.server'); return Response.json(await getPlayerSnapshot(), { headers: { 'Cache-Control': 'no-store' } }); }
  catch { return Response.json({ error: 'No se pudo consultar la conexión.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}
export async function handlePositionsPost(request: Request): Promise<Response> {
  if (!await verifyPositionToken(request.headers.get('Authorization'))) return Response.json({ error: 'No autorizado.' }, { status: 401 });
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return Response.json({ error: 'Se requiere application/json.' }, { status: 415 });
  let body;
  try { body = await readPositionBody(request); }
  catch (error) { return Response.json({ error: error instanceof RangeError ? 'Solicitud demasiado grande.' : 'Datos de jugadores no válidos.' }, { status: error instanceof RangeError ? 413 : 400 }); }
  try { const { replaceSnapshot } = await import('./positions.server'); const received_at = await replaceSnapshot(body.players); return Response.json({ ok: true, received_at }, { headers: { 'Cache-Control': 'no-store' } }); }
  catch { return Response.json({ error: 'No se pudo guardar la posición.' }, { status: 503 }); }
}
