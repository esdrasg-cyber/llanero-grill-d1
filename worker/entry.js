import catalogo from './catalogo.js';
import { ensureOperacionSchema, getOperacion, postOperacion } from './api.js';

const NO_STORE = { 'cache-control': 'no-store' };

function json(body, status = 200) {
  return Response.json(body, { status, headers: NO_STORE });
}

async function handleOperacion(request, env) {
  if (!env.OPS_TOKEN) {
    return json({ error: 'ops-token-not-configured' }, 500);
  }

  const token = request.headers.get('x-ops-token') ?? '';

  if (request.method === 'GET') {
    if (!env.OPS_TOKEN || token !== env.OPS_TOKEN) return json({ error: 'unauthorized' }, 401);
    await ensureOperacionSchema(env.DB);
    const operacion = await getOperacion(env.DB);
    if (!operacion) return json({ error: 'not_found' }, 404);
    return json(operacion);
  }

  if (request.method === 'POST') {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'invalid_json' }, 400);
    }
    if (!body || typeof body !== 'object' || !body.state || typeof body.state !== 'object') {
      return json({ error: 'invalid_body' }, 400);
    }
    if (typeof body.baseRevision !== 'number' || !Number.isInteger(body.baseRevision) || body.baseRevision < 0) {
      return json({ error: 'invalid_base_revision' }, 400);
    }

    const result = await postOperacion(env.DB, body, token, env.OPS_TOKEN);
    return json(result.body, result.status);
  }

  return json({ error: 'method_not_allowed' }, 405);
}

async function handleOpsVerify(request, env) {
  if (!env.OPS_TOKEN) return json({ error: 'ops-token-not-configured' }, 500);
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const token = request.headers.get('x-ops-token') ?? '';
  // Endpoint auxiliar para el gate: valida la clave sin escribir nada.
  if (token !== env.OPS_TOKEN) return json({ error: 'unauthorized' }, 401);
  return json({ ok: true, mode: 'd1' });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/api/health') return json({ ok: true, mode: 'd1' });
      if (url.pathname === '/api/catalogo') return catalogo.fetch(request, env);
      if (url.pathname === '/api/operacion') return await handleOperacion(request, env);
      if (url.pathname === '/api/ops-verify') return await handleOpsVerify(request, env);
      if (url.pathname.startsWith('/api/')) return json({ error: 'not_found' }, 404);
      // Todo lo demás se resuelve con los assets de `dist/` (SPA).
      return env.ASSETS.fetch(request);
    } catch (error) {
      console.error('llanero-grill worker:', error);
      return json({ error: 'internal_error' }, 500);
    }
  },
};