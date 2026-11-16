const OAUTH = 'https://zoom.us/oauth';
const API = 'https://api.zoom.us/v2';
const REFRESH_MARGIN_MS = 60 * 1000;

export class ZoomError extends Error {
  constructor(code, detail) {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
  }
}

/**
 * Zoom OAuth + Meetings client. All state lives in `store`; tokens are never
 * logged. Refresh is serialized per user because Zoom rotates refresh tokens.
 */
export function createZoom({ clientId, clientSecret, redirectUri, store, fetchImpl = fetch, now = Date.now, timeoutMs = 10000 }) {
  const basic = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
  const locks = new Map(); // sub -> tail promise

  async function request(url, init = {}) {
    try {
      return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) throw new ZoomError('zoom_timeout');
      throw new ZoomError('zoom_error', 'network');
    }
  }

  function withLock(sub, fn) {
    const run = (locks.get(sub) || Promise.resolve()).then(fn);
    const tail = run.catch(() => {});
    locks.set(sub, tail);
    tail.then(() => {
      if (locks.get(sub) === tail) locks.delete(sub);
    });
    return run;
  }

  async function tokenRequest(params) {
    const res = await request(`${OAUTH}/token`, {
      method: 'POST',
      headers: { Authorization: basic, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
    });
    return res;
  }

  function toTokens(data, previous) {
    if (!data || typeof data.access_token !== 'string') throw new ZoomError('zoom_error', 'bad token response');
    const refreshToken = typeof data.refresh_token === 'string' ? data.refresh_token : previous?.refreshToken;
    if (!refreshToken) throw new ZoomError('zoom_error', 'no refresh token');
    return {
      accessToken: data.access_token,
      refreshToken,
      expiresAt: now() + (Number(data.expires_in) || 3600) * 1000,
    };
  }

  /** Valid access token for `sub`; refreshes if stale (or if `staleToken` just got a 401). */
  function getAccessToken(sub, staleToken) {
    return withLock(sub, async () => {
      const tokens = await store.get(sub);
      if (!tokens) throw new ZoomError('not_connected');
      const stale = tokens.accessToken === staleToken || tokens.expiresAt - now() < REFRESH_MARGIN_MS;
      if (!stale) return tokens.accessToken;

      const res = await tokenRequest({ grant_type: 'refresh_token', refresh_token: tokens.refreshToken });
      if (!res.ok) {
        // Error shape for an invalid refresh token is undocumented: only 429/5xx keep the tokens.
        if (res.status === 429 || res.status >= 500) throw new ZoomError('zoom_error', `refresh ${res.status}`);
        await store.delete(sub);
        throw new ZoomError('not_connected');
      }
      let data;
      try {
        data = await res.json();
      } catch {
        throw new ZoomError('zoom_error', 'bad token response');
      }
      const fresh = toTokens(data, tokens);
      await store.set(sub, fresh); // persist the rotated refresh token before use
      return fresh.accessToken;
    });
  }

  async function callApi(sub, path, init = {}) {
    const send = (token) =>
      request(`${API}${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
    let token = await getAccessToken(sub);
    let res = await send(token);
    if (res.status === 401) {
      token = await getAccessToken(sub, token);
      res = await send(token);
      if (res.status === 401) {
        await store.delete(sub);
        throw new ZoomError('not_connected');
      }
    }
    return res;
  }

  return {
    buildAuthorizeUrl(state) {
      const url = new URL(`${OAUTH}/authorize`);
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('client_id', clientId);
      url.searchParams.set('redirect_uri', redirectUri);
      url.searchParams.set('state', state);
      return url.toString();
    },

    async isConnected(sub) {
      return (await store.get(sub)) !== null;
    },

    /** Exchanges the authorization code and stores the tokens under `sub`. */
    async connect(sub, code) {
      const res = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri });
      if (!res.ok) throw new ZoomError('zoom_error', `code exchange ${res.status}`);
      let data;
      try {
        data = await res.json();
      } catch {
        throw new ZoomError('zoom_error', 'bad token response');
      }
      await store.set(sub, toTokens(data));
    },

    /** Best-effort revoke at Zoom, then always delete locally. */
    async disconnect(sub) {
      const tokens = await store.get(sub);
      if (tokens) {
        try {
          await request(`${OAUTH}/revoke?token=${encodeURIComponent(tokens.accessToken)}`, {
            method: 'POST',
            headers: { Authorization: basic },
          });
        } catch {
          // ignore: local deletion below is what matters
        }
      }
      await store.delete(sub);
    },

    async createMeeting(sub, { topic, start_time, duration, timezone }) {
      const res = await callApi(sub, '/users/me/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, type: 2, start_time, duration, timezone }),
      });
      if (res.status !== 201 && res.status !== 200) throw new ZoomError('zoom_error', `create ${res.status}`);
      let data;
      try {
        data = await res.json();
      } catch {
        throw new ZoomError('zoom_error', 'bad meeting response');
      }
      if (!data || data.id == null || typeof data.join_url !== 'string') throw new ZoomError('zoom_error', 'bad meeting response');
      return { meetingId: String(data.id), joinUrl: data.join_url, passcode: data.password || '' };
    },

    /** Zoom's invitation text, or null if unavailable (caller falls back). */
    async getInvitation(sub, meetingId) {
      try {
        const res = await callApi(sub, `/meetings/${encodeURIComponent(meetingId)}/invitation`);
        if (!res.ok) return null;
        const data = await res.json();
        return typeof data.invitation === 'string' && data.invitation ? data.invitation.replace(/\r\n/g, '\n') : null;
      } catch {
        return null;
      }
    },
  };
}
