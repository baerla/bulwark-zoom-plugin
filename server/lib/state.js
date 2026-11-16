import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const STATE_TTL_MS = 10 * 60 * 1000;

const b64 = (buf) => Buffer.from(buf).toString('base64url');
const mac = (secret, data) => createHmac('sha256', secret).update(data).digest();

/**
 * Signed, single-use OAuth state bound to a user. Used nonces are kept in
 * memory until they expire, so a replayed callback is rejected.
 */
export function createStateManager({ secret, now = Date.now, random = () => randomBytes(16).toString('hex') }) {
  const used = new Map(); // nonce -> exp

  function prune() {
    const t = now();
    for (const [nonce, exp] of used) if (exp <= t) used.delete(nonce);
  }

  function sign(sub) {
    const payload = b64(JSON.stringify({ sub, nonce: random(), exp: now() + STATE_TTL_MS }));
    return `${payload}.${b64(mac(secret, payload))}`;
  }

  /** Returns the `sub` on success, otherwise null. Consumes the state. */
  function verify(state) {
    if (typeof state !== 'string') return null;
    const [payload, sig, extra] = state.split('.');
    if (!payload || !sig || extra !== undefined) return null;
    const expected = mac(secret, payload);
    let given;
    try {
      given = Buffer.from(sig, 'base64url');
    } catch {
      return null;
    }
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

    let data;
    try {
      data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    } catch {
      return null;
    }
    if (!data || typeof data.sub !== 'string' || typeof data.nonce !== 'string' || typeof data.exp !== 'number') return null;
    prune();
    if (data.exp <= now() || used.has(data.nonce)) return null;
    used.set(data.nonce, data.exp);
    return data.sub;
  }

  return { sign, verify };
}
