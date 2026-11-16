import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createOidcVerifier } from './lib/oidc.js';
import { createStateManager } from './lib/state.js';
import { createStore, parseKey } from './lib/store.js';
import { createZoom, ZoomError } from './lib/zoom.js';
import { fallbackInvitation } from './lib/invitation.js';

const MAX_BODY_BYTES = 16 * 1024;
const START_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;

class BadRequest extends Error {}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) tooLarge = true; // keep draining so the 400 can be delivered
      else chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return reject(new BadRequest('too large'));
      try {
        const data = JSON.parse(Buffer.concat(chunks).toString() || '{}');
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
        resolve(data);
      } catch {
        reject(new BadRequest('invalid json'));
      }
    });
    req.on('error', () => reject(new BadRequest('read error')));
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

const PAGE = (title, text) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;line-height:1.5}</style>
</head><body><h1>${title}</h1><p>${text}</p></body></html>`;

const PAGE_OK = PAGE('Zoom connected / Zoom verbunden', 'You can close this tab and click the Zoom button again.<br>Du kannst diesen Tab schließen und den Zoom-Button erneut klicken.');
const PAGE_FAIL = PAGE('Connection failed / Verbindung fehlgeschlagen', 'Please go back to your calendar and try again.<br>Bitte gehe zurück zum Kalender und versuche es erneut.');

function sendPage(res, status, html) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
  });
  res.end(html);
}

function validateMeeting(body) {
  const { topic, start_time, duration, timezone } = body;
  if (typeof topic !== 'string' || !topic.trim() || topic.length > 200) return null;
  if (typeof start_time !== 'string' || !START_TIME_RE.test(start_time) || Number.isNaN(Date.parse(start_time))) return null;
  if (!Number.isInteger(duration) || duration < 1 || duration > 1440) return null;
  if (typeof timezone !== 'string' || !timezone) return null;
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });
  } catch {
    return null;
  }
  return { topic: topic.trim(), start_time, duration, timezone };
}

const STATUS_FOR = { not_connected: 200, zoom_error: 502, zoom_timeout: 504 };

/**
 * Builds the request listener. `verify(token)` returns claims with `sub` or null.
 * `log` receives method, path, status and error code only.
 */
export function createApp({ verify, zoom, state, log = () => {} }) {
  async function authenticate(req) {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer ')) return null;
    return verify(auth.slice(7));
  }

  async function route(req, res, path, query) {
    if (req.method === 'GET' && path === '/health') { sendJson(res, 200, { status: 'ok' }); return { status: 200 }; }

    if (req.method === 'GET' && path === '/api/zoom/callback') {
      const sub = state.verify(query.get('state'));
      const code = query.get('code');
      if (!sub || !code) {
        sendPage(res, 400, PAGE_FAIL);
        return { status: 400, error: 'bad_state' };
      }
      try {
        await zoom.connect(sub, code);
      } catch (err) {
        sendPage(res, 502, PAGE_FAIL);
        return { status: 502, error: err instanceof ZoomError ? err.code : 'zoom_error' };
      }
      sendPage(res, 200, PAGE_OK);
      return { status: 200 };
    }

    if (req.method === 'POST' && path.startsWith('/api/zoom/')) {
      const action = path.slice('/api/zoom/'.length);
      if (!['status', 'connect', 'meetings', 'disconnect'].includes(action)) {
        sendJson(res, 404, { error: 'not_found' });
        return { status: 404, error: 'not_found' };
      }
      const claims = await authenticate(req);
      if (!claims) {
        sendJson(res, 401, { error: 'unauthorized' });
        return { status: 401, error: 'unauthorized' };
      }
      const sub = claims.sub;
      let body = {};
      if (action === 'meetings') body = await readJson(req);

      if (action === 'status') {
        sendJson(res, 200, { connected: await zoom.isConnected(sub) });
        return { status: 200 };
      }
      if (action === 'connect') {
        sendJson(res, 200, { authorizeUrl: zoom.buildAuthorizeUrl(state.sign(sub)) });
        return { status: 200 };
      }
      if (action === 'disconnect') {
        await zoom.disconnect(sub);
        sendJson(res, 200, { connected: false });
        return { status: 200 };
      }

      const input = validateMeeting(body);
      if (!input) {
        sendJson(res, 400, { error: 'bad_request' });
        return { status: 400, error: 'bad_request' };
      }
      try {
        const meeting = await zoom.createMeeting(sub, input);
        const invitation = (await zoom.getInvitation(sub, meeting.meetingId)) || fallbackInvitation(meeting);
        sendJson(res, 200, { ...meeting, invitation });
        return { status: 200 };
      } catch (err) {
        const code = err instanceof ZoomError ? err.code : 'zoom_error';
        // not_connected is an expected state, not a failure: 200 with an error code would hide it, so use 409.
        const status = code === 'not_connected' ? 409 : STATUS_FOR[code] || 502;
        sendJson(res, status, { error: code });
        return { status, error: code };
      }
    }

    sendJson(res, 404, { error: 'not_found' });
    return { status: 404, error: 'not_found' };
  }

  return async function handler(req, res) {
    let path = '/';
    let outcome = { status: 500, error: 'internal' };
    try {
      const url = new URL(req.url, 'http://localhost');
      path = url.pathname;
      outcome = await route(req, res, path, url.searchParams);
    } catch (err) {
      const bad = err instanceof BadRequest;
      outcome = { status: bad ? 400 : 500, error: bad ? 'bad_request' : 'internal' };
      if (!res.headersSent) sendJson(res, outcome.status, { error: outcome.error });
    }
    log(req.method, path, outcome.status, outcome.error);
  };
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`${name} environment variable is required`);
    process.exit(1);
  }
  return value;
}

function main() {
  const issuer = requireEnv('OIDC_ISSUER_URL');
  const clientId = requireEnv('ZOOM_CLIENT_ID');
  const clientSecret = requireEnv('ZOOM_CLIENT_SECRET');
  const publicBase = requireEnv('PUBLIC_BASE_URL').replace(/\/+$/, '');
  const stateSecret = requireEnv('STATE_SECRET');
  const keyValue = requireEnv('TOKEN_ENCRYPTION_KEY');
  let key;
  try {
    key = parseKey(keyValue);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  if (stateSecret.length < 32) {
    console.error('STATE_SECRET must be at least 32 characters');
    process.exit(1);
  }
  const port = parseInt(process.env.PORT || '3001', 10);
  const storePath = process.env.TOKEN_STORE_PATH || '/data/tokens.json';

  const store = createStore({ path: storePath, key });
  const zoom = createZoom({ clientId, clientSecret, redirectUri: `${publicBase}/api/zoom/callback`, store });
  const handler = createApp({
    verify: createOidcVerifier({ issuerUrl: issuer }),
    zoom,
    state: createStateManager({ secret: stateSecret }),
    log: (method, path, status, error) => console.log(`${method} ${path} ${status}${error ? ` ${error}` : ''}`),
  });
  createServer(handler).listen(port, () => console.log(`Zoom sidecar listening on :${port}`));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
