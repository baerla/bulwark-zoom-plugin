import { randomBytes } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../lib/store.js';
import { createZoom } from '../lib/zoom.js';

export const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Mock fetch driven by `handlers`: functions (url, init) => Response, matched by "METHOD url-prefix". */
export function mockFetch(handlers) {
  const calls = [];
  const fn = async (url, init = {}) => {
    const method = init.method || 'GET';
    calls.push({ url: String(url), method, init });
    for (const [key, handler] of Object.entries(handlers)) {
      const [m, prefix] = key.split(' ');
      if (m === method && String(url).startsWith(prefix)) return handler(String(url), init, calls);
    }
    throw new Error(`unmocked ${method} ${url}`);
  };
  fn.calls = calls;
  return fn;
}

export async function makeZoom({ handlers, now = () => 1_000_000, timeoutMs } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'zoom-test-'));
  const store = createStore({ path: join(dir, 'tokens.json'), key: randomBytes(32) });
  const fetchImpl = mockFetch(handlers || {});
  const zoom = createZoom({
    clientId: 'CID',
    clientSecret: 'CSECRET',
    redirectUri: 'https://mail.example.org/api/zoom/callback',
    store,
    fetchImpl,
    now,
    timeoutMs,
  });
  return { zoom, store, fetchImpl };
}

export const tokenResponse = (n) => json(200, { access_token: `AT${n}`, refresh_token: `RT${n}`, expires_in: 3600 });
