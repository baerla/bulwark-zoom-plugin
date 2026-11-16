import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createServer } from 'node:http';
import { createApp } from '../index.js';
import { createStateManager } from '../lib/state.js';
import { makeZoom, json, tokenResponse } from './helpers.mjs';

const INPUT = { topic: 'T', start_time: '2026-12-01T10:00:00', duration: 30, timezone: 'Europe/Berlin' };
const MEETING = { id: 987654321, join_url: 'https://zoom.us/j/987654321', password: 'pw' };

let server, base, ctx, logs;
beforeEach(async () => {
  logs = [];
  ctx = await makeZoom({
    handlers: {
      'POST https://zoom.us/oauth/token': () => tokenResponse(1),
      'POST https://api.zoom.us/v2/users/me/meetings': () => json(201, MEETING),
      'GET https://api.zoom.us/v2/meetings/987654321/invitation': () => json(200, { invitation: 'Hi\r\nJoin' }),
      'POST https://zoom.us/oauth/revoke': () => json(200, {}),
    },
  });
  const verify = async (token) => (token === 'good' ? { sub: 'user-1' } : null);
  const state = createStateManager({ secret: 's'.repeat(32) });
  const handler = createApp({ verify, zoom: ctx.zoom, state, log: (...a) => logs.push(a.join(' ')) });
  server = createServer(handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(() => new Promise((r) => server.close(r)));

const post = (path, body, token = 'good') =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });

async function connect() {
  const { authorizeUrl } = await (await post('/api/zoom/connect')).json();
  const state = new URL(authorizeUrl).searchParams.get('state');
  return fetch(`${base}/api/zoom/callback?code=CODE&state=${state}`);
}

describe('routes', () => {
  it('health is open', async () => {
    expect(await (await fetch(`${base}/health`)).json()).toEqual({ status: 'ok' });
  });

  it('rejects protected routes without or with a bad token', async () => {
    for (const action of ['status', 'connect', 'meetings', 'disconnect']) {
      expect((await post(`/api/zoom/${action}`, INPUT, null)).status).toBe(401);
      expect((await post(`/api/zoom/${action}`, INPUT, 'bad')).status).toBe(401);
    }
  });

  it('connects through connect → callback → status', async () => {
    expect(await (await post('/api/zoom/status')).json()).toEqual({ connected: false });
    const res = await connect();
    expect(res.status).toBe(200);
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(await (await post('/api/zoom/status')).json()).toEqual({ connected: true });
  });

  it('rejects a callback with a forged or replayed state', async () => {
    expect((await fetch(`${base}/api/zoom/callback?code=C&state=forged`)).status).toBe(400);
    const { authorizeUrl } = await (await post('/api/zoom/connect')).json();
    const state = new URL(authorizeUrl).searchParams.get('state');
    expect((await fetch(`${base}/api/zoom/callback?code=C&state=${state}`)).status).toBe(200);
    expect((await fetch(`${base}/api/zoom/callback?code=C&state=${state}`)).status).toBe(400);
  });

  it('creates a meeting with Zoom invitation text', async () => {
    await connect();
    const res = await post('/api/zoom/meetings', INPUT);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      meetingId: '987654321',
      joinUrl: MEETING.join_url,
      passcode: 'pw',
      invitation: 'Hi\nJoin',
    });
  });

  it('falls back to a generated invitation when Zoom has none', async () => {
    ctx.fetchImpl.calls.length = 0;
    await connect();
    const failing = await makeZoom({
      handlers: {
        'POST https://zoom.us/oauth/token': () => tokenResponse(1),
        'POST https://api.zoom.us/v2/users/me/meetings': () => json(201, MEETING),
        'GET https://api.zoom.us/v2/meetings/987654321/invitation': () => json(403, {}),
      },
    });
    await failing.store.set('user-1', { accessToken: 'A', refreshToken: 'R', expiresAt: 9e15 });
    const handler = createApp({
      verify: async () => ({ sub: 'user-1' }),
      zoom: failing.zoom,
      state: createStateManager({ secret: 's'.repeat(32) }),
    });
    const s = createServer(handler);
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    const res = await fetch(`http://127.0.0.1:${s.address().port}/api/zoom/meetings`, {
      method: 'POST',
      headers: { Authorization: 'Bearer x', 'Content-Type': 'application/json' },
      body: JSON.stringify(INPUT),
    });
    const data = await res.json();
    await new Promise((r) => s.close(r));
    expect(res.status).toBe(200);
    expect(data.invitation).toContain(MEETING.join_url);
    expect(data.invitation).toContain('987 6543 21');
    expect(data.invitation).toContain('Passcode: pw');
  });

  it('answers not_connected when the user has no tokens', async () => {
    const res = await post('/api/zoom/meetings', INPUT);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'not_connected' });
  });

  it('validates meeting input', async () => {
    await connect();
    const bad = [
      { ...INPUT, topic: '' },
      { ...INPUT, start_time: '2026-12-01T10:00' },
      { ...INPUT, duration: 0 },
      { ...INPUT, duration: 1441 },
      { ...INPUT, timezone: 'Mars/Base' },
    ];
    for (const body of bad) expect((await post('/api/zoom/meetings', body)).status).toBe(400);
    expect((await post('/api/zoom/meetings', '{nope')).status).toBe(400);
    expect((await post('/api/zoom/meetings', 'x'.repeat(20000))).status).toBe(400);
  });

  it('disconnects', async () => {
    await connect();
    expect(await (await post('/api/zoom/disconnect')).json()).toEqual({ connected: false });
    expect(await (await post('/api/zoom/status')).json()).toEqual({ connected: false });
  });

  it('returns 404 for unknown routes', async () => {
    expect((await fetch(`${base}/nope`)).status).toBe(404);
    expect((await post('/api/zoom/nope')).status).toBe(404);
  });

  it('never logs tokens, codes, state or the secret', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    await connect();
    await post('/api/zoom/meetings', INPUT);
    await post('/api/zoom/disconnect');
    const output = [...logs, ...spy.mock.calls.flat(), ...err.mock.calls.flat()].join('\n');
    spy.mockRestore();
    err.mockRestore();
    expect(logs.length).toBeGreaterThan(0);
    for (const secret of ['AT1', 'RT1', 'CSECRET', 'CODE', 'state=', 'good']) expect(output).not.toContain(secret);
  });
});
