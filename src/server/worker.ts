import {ApiError, commandRoom, createRoom, listRooms, normalizedEmail, readRoom, type Actor} from './rooms';
import {RoomStore, type DatabaseBinding} from './store';
import {publicCatalog, siteResponse} from './site';

type Env = {DB: DatabaseBinding};
const securityHeaders = {
  'cache-control': 'no-store, private',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'vary': 'oai-authenticated-user-id, oai-authenticated-user-email',
};
function json(value: unknown, status = 200, retryAfterSeconds?: number) {return Response.json(value, {status, headers: {...securityHeaders,
  ...(retryAfterSeconds ? {'retry-after': String(retryAfterSeconds)} : {})}});}
function identity(request: Request): Actor {
  // These headers are injected by Sites dispatch, not accepted from client JSON or cookies.
  const id = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email');
  if (!id || !email) throw new ApiError(401, 'sign_in_required', 'Sign in with ChatGPT to use your private tables.');
  return {id, email: normalizedEmail(email)};
}
async function readBody(request: Request) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new ApiError(415, 'json_required', 'Send a JSON decision.');
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, 'invalid_json', 'A JSON body is required.');
  let size = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 16_384) {await reader.cancel(); throw new ApiError(413, 'body_too_large', 'This decision is too large.');}
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {body.set(chunk, offset); offset += chunk.byteLength;}
  try {return JSON.parse(new TextDecoder().decode(body));} catch {throw new ApiError(400, 'invalid_json', 'The request is not valid JSON.');}
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const url = new URL(request.url);
      if (!url.pathname.startsWith('/api/')) return siteResponse(request);
      const actor = identity(request);
      if (request.method === 'GET' && url.pathname === '/api/me') return json(actor);
      if (request.method === 'GET' && url.pathname === '/api/catalog') return json(publicCatalog());
      if (!env.DB) throw new ApiError(503, 'storage_unavailable', 'The table database is not available.');
      const store = new RoomStore(env.DB);
      if (request.method === 'GET' && url.pathname === '/api/rooms') return json({rooms: await listRooms(store, actor, url.searchParams.get('archived') === 'true')});
      const match = /^\/api\/rooms\/(g-[a-zA-Z0-9_-]{16,80})$/.exec(url.pathname);
      if (request.method === 'GET' && match) {
        const room = await readRoom(store, actor, match[1], url.searchParams.get('revision'));
        return room === null ? new Response(null, {status: 204, headers: securityHeaders}) : json({room});
      }
      if (request.method !== 'POST') throw new ApiError(405, 'method_not_allowed', 'Use a supported table action.');
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') throw new ApiError(403, 'cross_origin', 'Submit decisions from this site.');
      const input = await readBody(request);
      if (url.pathname === '/api/rooms') return json(await createRoom(store, actor, input));
      if (match) return json(await commandRoom(store, actor, match[1], input));
      throw new ApiError(404, 'not_found', 'Route not found.');
    } catch (error) {
      if (error instanceof ApiError) return json({error: {code: error.code, message: error.message}}, error.status, error.retryAfterSeconds);
      // Keep payloads, identities and engine objects out of logs and responses.
      console.error('Unexpected table request failure.');
      return json({error: {code: 'internal_error', message: 'The request could not be completed. Your last saved decision is safe.'}}, 500);
    }
  },
};
