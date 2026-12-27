export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/catalogo' && request.method === 'GET') {
      const { results } = await env.DB.prepare('SELECT id, nombre, centavos, disponible FROM productos ORDER BY id').all();
      return Response.json(results);
    }
    return env.ASSETS.fetch(request);
  },
};
