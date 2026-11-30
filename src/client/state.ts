export type Message = string | {message?: string; data?: Array<{type?: number; value: string}>};
export function messageText(value: Message | undefined, players: Array<{color: string; name: string}> = []): string {
  if (typeof value === 'string') return value;
  if (!value) return '';
  return (value.message ?? '').replace(/\$\{(\d+)\}/g, (_, index) => {
    const item = value.data?.[Number(index)];
    return players.find(p => p.color === item?.value)?.name ?? item?.value ?? '';
  }).replace(/:r:mc:/g, ' M€').replace(/:r:(\w+):/g, ' $1').replace(/:cr:(\w+):/g, ' $1');
}

export function newerRoom(current: any, incoming: any, selectedId: string | null) {
  if (!incoming || incoming.id !== selectedId) return current;
  if (current?.id === incoming.id && incoming.revision < current.revision) return current;
  return incoming;
}

export function roomIdFromHash(hash: string) {
  return /^#\/table\/(g-[a-zA-Z0-9_-]{16,80})$/.exec(hash)?.[1] ?? null;
}

export class RequestError extends Error {
  status: number;
  code: string;
  retryAfterSeconds?: number;
  constructor(message: string, status = 0, code = 'connection', retryAfterSeconds?: number) {super(message); this.status = status; this.code = code; this.retryAfterSeconds = retryAfterSeconds;}
}

export function parseRetryAfter(header: string | null): number {
  if (header === null || !/^\d+$/.test(header.trim())) return 5;
  return Math.max(1, Math.min(60, Number(header.trim())));
}

export function retainPendingAfter(error: RequestError): boolean {
  if (terminalTableFailure(error)) return false;
  return error.status === 0 || error.status === 429 || error.status >= 500;
}

export function terminalTableFailure(error: RequestError): boolean {
  return (error.status === 507 && error.code === 'table_capacity') ||
    (error.status === 503 && ['saved_version_unavailable', 'version_unavailable'].includes(error.code));
}

export function forgetPendingRequest(actorId: string, storage?: Pick<Storage, 'removeItem'>): void {
  try {(storage ?? sessionStorage).removeItem(`mars-pending:${actorId}`);} catch {/* Storage is optional. */}
}

export function requestDelay(cooldownUntil: number, normalDelay: number, now = Date.now()): number {
  return Math.max(normalDelay, cooldownUntil - now, 0);
}

export function catalogueLookup(data: any) {
  return Object.fromEntries([...(data.cards ?? []), ...(data.standardProjects ?? [])].map((card: any) => [card.name, {...card, startingMegaCredits: card.startingMoney ?? card.startingMegaCredits}]));
}

export async function requestJSON(endpoint: string, body?: unknown, signal?: AbortSignal) {
  let response: Response;
  try {
    response = await fetch(endpoint, {method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store',
      signal, headers: body === undefined ? {} : {'content-type': 'application/json'}, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
  } catch {throw new RequestError('Connection interrupted. Your last saved turn is safe.');}
  if (response.status === 204) return null;
  let data: any;
  try {data = await response.json();} catch {
    // Sites may return an HTML sign-in/access page instead of our JSON API envelope.
    // Preserve those statuses so the app clears its previous private view.
    if (response.status === 401) throw new RequestError('Sign in again to access your private tables.', 401, 'sign_in_required');
    if (response.status === 403) throw new RequestError('This account no longer has access to this table.', 403, 'access_denied');
    if (response.status === 429) throw new RequestError('Please wait before checking this table again.', 429, 'replay_rate_limited', parseRetryAfter(response.headers.get('retry-after')));
    throw new RequestError('The server response could not be read. Retry to check whether your decision was saved.');
  }
  if (!response.ok) throw new RequestError(data.error?.message ?? 'The request could not be completed.', response.status, data.error?.code, response.status === 429 ? parseRetryAfter(response.headers.get('retry-after')) : undefined);
  return data;
}
