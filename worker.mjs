// wrapped.theopentv.com on Cloudflare: the files in site/, and the one lookup.
import { onRequestPost } from './functions/api/wrapped.js';
export default {
  fetch(request, env) {
    if (new URL(request.url).pathname !== '/api/wrapped') return env.ASSETS.fetch(request);
    return request.method === 'POST' ? onRequestPost({ request, env }) : new Response(null, { status: 405 });
  },
};
