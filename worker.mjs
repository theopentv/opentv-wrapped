// wrapped.theopentv.com on Cloudflare: the files in site/, the one lookup, and the count of Wrappeds made.
import { onRequestPost } from './functions/api/wrapped.js';
export default {
  fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path !== '/api/wrapped' && path !== '/api/count') return env.ASSETS.fetch(request);
    if (request.method !== 'POST') return new Response(null, { status: 405 });
    return path === '/api/count' ? count(env) : onRequestPost({ request, env });
  },
};
// One more today. It isn't given the request, so the day and the number are all it can keep.
async function count(env) {
  try {
    await env.COUNT.prepare('INSERT INTO made (day, n) VALUES (?1, 1) ON CONFLICT (day) DO UPDATE SET n = n + 1').bind(new Date().toISOString().slice(0, 10)).run();
    return new Response(null, { status: 204 });
  } catch { return new Response(null, { status: 503 }); }
}
