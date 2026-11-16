import { describe, it, expect } from 'vitest';
import { createStateManager, STATE_TTL_MS } from '../lib/state.js';

function make() {
  let t = 1_000_000;
  let n = 0;
  const mgr = createStateManager({ secret: 's'.repeat(32), now: () => t, random: () => `nonce${n++}` });
  return { mgr, advance: (ms) => (t += ms) };
}

describe('state', () => {
  it('round-trips the sub', () => {
    const { mgr } = make();
    expect(mgr.verify(mgr.sign('user-1'))).toBe('user-1');
  });

  it('rejects tampered payload and signature', () => {
    const { mgr } = make();
    const [p, s] = mgr.sign('user-1').split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'admin', nonce: 'x', exp: 9e15 })).toString('base64url');
    expect(mgr.verify(`${forged}.${s}`)).toBeNull();
    expect(mgr.verify(`${p}.${s.slice(0, -2)}AA`)).toBeNull();
    expect(mgr.verify('garbage')).toBeNull();
    expect(mgr.verify(null)).toBeNull();
  });

  it('rejects a state signed with another secret', () => {
    const { mgr } = make();
    const other = createStateManager({ secret: 'x'.repeat(32) });
    expect(mgr.verify(other.sign('u'))).toBeNull();
  });

  it('expires after the TTL', () => {
    const { mgr, advance } = make();
    const state = mgr.sign('u');
    advance(STATE_TTL_MS + 1);
    expect(mgr.verify(state)).toBeNull();
  });

  it('is single use', () => {
    const { mgr } = make();
    const state = mgr.sign('u');
    expect(mgr.verify(state)).toBe('u');
    expect(mgr.verify(state)).toBeNull();
  });
});
