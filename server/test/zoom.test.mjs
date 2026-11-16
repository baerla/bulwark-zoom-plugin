import { describe, it, expect } from 'vitest';
import { makeZoom, json, tokenResponse } from './helpers.mjs';

const MEETING = { id: 123456789, join_url: 'https://zoom.us/j/123456789', password: 'pw' };
const INPUT = { topic: 'T', start_time: '2026-12-01T10:00:00', duration: 30, timezone: 'Europe/Berlin' };

describe('zoom', () => {
  it('builds an authorize URL without scope', async () => {
    const { zoom } = await makeZoom();
    const url = new URL(zoom.buildAuthorizeUrl('STATE'));
    expect(url.origin + url.pathname).toBe('https://zoom.us/oauth/authorize');
    expect(url.searchParams.get('client_id')).toBe('CID');
    expect(url.searchParams.get('redirect_uri')).toBe('https://mail.example.org/api/zoom/callback');
    expect(url.searchParams.get('state')).toBe('STATE');
    expect(url.searchParams.has('scope')).toBe(false);
  });

  it('exchanges the code with Basic auth and stores tokens', async () => {
    const { zoom, store, fetchImpl } = await makeZoom({ handlers: { 'POST https://zoom.us/oauth/token': () => tokenResponse(1) } });
    await zoom.connect('u', 'CODE');
    const call = fetchImpl.calls[0];
    expect(call.init.headers.Authorization).toBe(`Basic ${Buffer.from('CID:CSECRET').toString('base64')}`);
    const body = new URLSearchParams(call.init.body);
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('CODE');
    expect(body.get('redirect_uri')).toBe('https://mail.example.org/api/zoom/callback');
    expect((await store.get('u')).refreshToken).toBe('RT1');
  });

  it('refreshes an expired token and persists the rotated refresh token', async () => {
    const { zoom, store } = await makeZoom({
      handlers: {
        'POST https://zoom.us/oauth/token': () => tokenResponse(2),
        'POST https://api.zoom.us/v2/users/me/meetings': (_u, init) =>
          json(init.headers.Authorization === 'Bearer AT2' ? 201 : 401, MEETING),
      },
    });
    await store.set('u', { accessToken: 'AT1', refreshToken: 'RT1', expiresAt: 0 });
    const meeting = await zoom.createMeeting('u', INPUT);
    expect(meeting).toEqual({ meetingId: '123456789', joinUrl: MEETING.join_url, passcode: 'pw' });
    expect((await store.get('u')).refreshToken).toBe('RT2');
  });

  it('shares one refresh between concurrent requests', async () => {
    let refreshes = 0;
    const { zoom, store } = await makeZoom({
      handlers: {
        'POST https://zoom.us/oauth/token': async () => {
          refreshes++;
          await new Promise((r) => setTimeout(r, 10));
          return tokenResponse(2);
        },
        'POST https://api.zoom.us/v2/users/me/meetings': () => json(201, MEETING),
      },
    });
    await store.set('u', { accessToken: 'AT1', refreshToken: 'RT1', expiresAt: 0 });
    await Promise.all(Array.from({ length: 10 }, () => zoom.createMeeting('u', INPUT)));
    expect(refreshes).toBe(1);
  });

  it('treats a rejected refresh as not connected and deletes the tokens', async () => {
    for (const status of [400, 401]) {
      const { zoom, store } = await makeZoom({ handlers: { 'POST https://zoom.us/oauth/token': () => json(status, { reason: 'x' }) } });
      await store.set('u', { accessToken: 'AT1', refreshToken: 'RT1', expiresAt: 0 });
      await expect(zoom.createMeeting('u', INPUT)).rejects.toMatchObject({ code: 'not_connected' });
      expect(await store.get('u')).toBeNull();
    }
  });

  it('keeps the tokens on 429/5xx during refresh', async () => {
    for (const status of [429, 503]) {
      const { zoom, store } = await makeZoom({ handlers: { 'POST https://zoom.us/oauth/token': () => json(status, {}) } });
      await store.set('u', { accessToken: 'AT1', refreshToken: 'RT1', expiresAt: 0 });
      await expect(zoom.createMeeting('u', INPUT)).rejects.toMatchObject({ code: 'zoom_error' });
      expect(await store.get('u')).not.toBeNull();
    }
  });

  it('refreshes once and retries once on API 401', async () => {
    let attempts = 0;
    const { zoom, store, fetchImpl } = await makeZoom({
      handlers: {
        'POST https://zoom.us/oauth/token': () => tokenResponse(2),
        'POST https://api.zoom.us/v2/users/me/meetings': () => (++attempts === 1 ? json(401, {}) : json(201, MEETING)),
      },
    });
    await store.set('u', { accessToken: 'AT1', refreshToken: 'RT1', expiresAt: 1_000_000 + 3600_000 });
    await zoom.createMeeting('u', INPUT);
    expect(attempts).toBe(2);
    expect(fetchImpl.calls.filter((c) => c.url.includes('/oauth/token'))).toHaveLength(1);
  });

  it('does not loop when the retry is also 401', async () => {
    const { zoom, store } = await makeZoom({
      handlers: {
        'POST https://zoom.us/oauth/token': () => tokenResponse(2),
        'POST https://api.zoom.us/v2/users/me/meetings': () => json(401, {}),
      },
    });
    await store.set('u', { accessToken: 'AT1', refreshToken: 'RT1', expiresAt: 1_000_000 + 3600_000 });
    await expect(zoom.createMeeting('u', INPUT)).rejects.toMatchObject({ code: 'not_connected' });
    expect(await store.get('u')).toBeNull();
  });

  it('maps API errors and timeouts', async () => {
    const fresh = { accessToken: 'AT1', refreshToken: 'RT1', expiresAt: 1_000_000 + 3600_000 };
    let a = await makeZoom({ handlers: { 'POST https://api.zoom.us/v2/users/me/meetings': () => json(429, {}) } });
    await a.store.set('u', fresh);
    await expect(a.zoom.createMeeting('u', INPUT)).rejects.toMatchObject({ code: 'zoom_error' });

    const b = await makeZoom({
      timeoutMs: 20,
      handlers: {
        'POST https://api.zoom.us/v2/users/me/meetings': (_u, init) =>
          new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(init.signal.reason))),
      },
    });
    await b.store.set('u', fresh);
    await expect(b.zoom.createMeeting('u', INPUT)).rejects.toMatchObject({ code: 'zoom_timeout' });
  });

  it('returns null for a missing invitation instead of throwing', async () => {
    const { zoom, store } = await makeZoom({ handlers: { 'GET https://api.zoom.us/v2/meetings/1/invitation': () => json(403, {}) } });
    await store.set('u', { accessToken: 'AT1', refreshToken: 'RT1', expiresAt: 1_000_000 + 3600_000 });
    expect(await zoom.getInvitation('u', '1')).toBeNull();
  });

  it('revokes best-effort and deletes locally even if revoke fails', async () => {
    const { zoom, store } = await makeZoom({ handlers: { 'POST https://zoom.us/oauth/revoke': () => json(500, {}) } });
    await store.set('u', { accessToken: 'AT1', refreshToken: 'RT1', expiresAt: 1 });
    await zoom.disconnect('u');
    expect(await zoom.isConnected('u')).toBe(false);
  });
});
