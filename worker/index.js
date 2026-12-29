// Canal beta de wwwiiu (Cloudflare Worker). Liaison KV attendue : BETA
//   key:<CLE>     -> nom du testeur          (cree a la main : la cle est valable)
//   bound:<CLE>   -> empreinte de la console (cree a la premiere utilisation)
//   file:<NOM>    -> version.txt, name.txt et wwwiiu.wuhb de la beta
// L'application envoie les en-tetes X-Beta-Key et X-Beta-Device (64 caracteres hexadecimaux).

const FILES = { 'version.txt': 'text/plain', 'name.txt': 'text/plain', 'wwwiiu.wuhb': 'application/octet-stream' };

// une cle = 64 signes, chiffres et lettres majuscules ; minuscules, espaces et tirets sont acceptes
function normalizeKey(text) {
  const s = String(text || '').toUpperCase().replace(/[\s-]/g, '');
  return /^[0-9A-Z]{64}$/.test(s) ? s : null;
}

function refuse(status, reason) {
  return new Response(reason + '\n', { status, headers: { 'Cache-Control': 'no-store' } });
}

async function onRequest({ request, env, params }) {
  if (request.method !== 'GET') return refuse(405, 'method');
  const name = String(params.file);
  if (!Object.prototype.hasOwnProperty.call(FILES, name)) return refuse(404, 'file');

  const key = normalizeKey(request.headers.get('X-Beta-Key'));
  const device = String(request.headers.get('X-Beta-Device') || '').toLowerCase();
  if (!key || !/^[0-9a-f]{64}$/.test(device)) return refuse(403, 'invalid');
  if (await env.BETA.get('key:' + key) === null) return refuse(403, 'unknown');

  const bound = await env.BETA.get('bound:' + key);
  if (bound === null) await env.BETA.put('bound:' + key, device); // premiere utilisation
  else if (bound !== device) return refuse(403, 'used');

  const body = await env.BETA.get('file:' + name, 'arrayBuffer');
  if (body === null) return refuse(404, 'empty');
  return new Response(body, { headers: { 'Content-Type': FILES[name], 'Cache-Control': 'no-store' } });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/beta/')) return onRequest({ request, env, params: { file: path.slice(6) } });
    return env.ASSETS.fetch(request); // tout le reste : le site comme avant
  }
};
