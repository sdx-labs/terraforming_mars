import assets from 'virtual:site-assets';

const headers = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'",
};

export function siteResponse(request: Request): Response {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', {status: 405, headers});
  const path = new URL(request.url).pathname;
  const asset = assets.files[path];
  if (asset) return new Response(request.method === 'HEAD' ? null : asset.content, {headers: {...headers, 'content-type': asset.type, 'cache-control': 'public, max-age=31536000, immutable'}});
  if (path !== '/' && path !== '/index.html') return new Response('Not found', {status: 404, headers});
  return new Response(request.method === 'HEAD' ? null : assets.html, {headers: {...headers, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'}});
}

export function publicCatalog() {return assets.catalog;}
