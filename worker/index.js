// Canal beta de wwwiiu (Cloudflare Worker). Liaison KV attendue : BETA
//   key:<CLE>     -> nom du testeur          (cree a la main : la cle est valable)
//   bound:<CLE>   -> empreinte de la console (cree a la premiere utilisation)
//   file:<NOM>    -> version.txt, name.txt et wwwiiu.wuhb de la beta
//   report:<NOM>  -> dernier rapport de test envoye par ce testeur (efface au bout de 30 jours)
// L'application envoie les en-tetes X-Beta-Key et X-Beta-Device (64 caracteres hexadecimaux).

const FILES = { 'version.txt': 'text/plain', 'name.txt': 'text/plain', 'wwwiiu.wuhb': 'application/octet-stream',
  'wwwiiu.sig': 'application/octet-stream' };

// une cle = 64 signes, chiffres et lettres majuscules ; minuscules, espaces et tirets sont acceptes
function normalizeKey(text) {
  const s = String(text || '').toUpperCase().replace(/[\s-]/g, '');
  return /^[0-9A-Z]{64}$/.test(s) ? s : null;
}

function refuse(status, reason) {
  return new Response(reason + '\n', { status, headers: { 'Cache-Control': 'no-store' } });
}

async function onRequest({ request, env, params }) {
  const post = request.method === 'POST' && params.file === 'report';
  if (request.method !== 'GET' && !post) return refuse(405, 'method');
  const name = String(params.file);
  if (!post && !Object.prototype.hasOwnProperty.call(FILES, name)) return refuse(404, 'file');

  const key = normalizeKey(request.headers.get('X-Beta-Key'));
  const device = String(request.headers.get('X-Beta-Device') || '').toLowerCase();
  if (!key || !/^[0-9a-f]{64}$/.test(device)) return refuse(403, 'invalid');
  const tester = await env.BETA.get('key:' + key);
  if (tester === null) return refuse(403, 'unknown');

  const bound = await env.BETA.get('bound:' + key);
  if (bound === null) await env.BETA.put('bound:' + key, device); // premiere utilisation
  else if (bound !== device) return refuse(403, 'used');

  if (post) {
    // un seul rapport garde par testeur, de taille limitee
    if (Number(request.headers.get('Content-Length') || 0) > 100000) return refuse(413, 'size');
    const text = (await request.text()).slice(0, 100000);
    const who = String(tester).replace(/[^\w .-]/g, '').slice(0, 40) || key.slice(0, 8);
    await env.BETA.put('report:' + who, new Date().toISOString() + '\n' + text, { expirationTtl: 30 * 24 * 3600 });
    return new Response('ok\n', { headers: { 'Cache-Control': 'no-store' } });
  }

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
