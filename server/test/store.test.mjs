import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createStore, parseKey } from '../lib/store.js';

let dir;
let path;
const key = randomBytes(32);
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'zoom-store-'));
  path = join(dir, 'tokens.json');
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('store', () => {
  it('round-trips and deletes', async () => {
    const store = createStore({ path, key });
    expect(await store.get('a')).toBeNull();
    await store.set('a', { accessToken: 'AT', refreshToken: 'RT', expiresAt: 1 });
    expect(await store.get('a')).toEqual({ accessToken: 'AT', refreshToken: 'RT', expiresAt: 1 });
    await store.delete('a');
    expect(await store.get('a')).toBeNull();
  });

  it('does not write plaintext tokens', async () => {
    const store = createStore({ path, key });
    await store.set('a', { accessToken: 'SECRET-AT', refreshToken: 'SECRET-RT', expiresAt: 1 });
    const raw = await readFile(path, 'utf8');
    expect(raw).not.toContain('SECRET');
  });

  it('cannot be read with another key', async () => {
    await createStore({ path, key }).set('a', { accessToken: 'x' });
    expect(await createStore({ path, key: randomBytes(32) }).get('a')).toBeNull();
  });

  it('keeps concurrent writes for different users', async () => {
    const store = createStore({ path, key });
    await Promise.all(Array.from({ length: 20 }, (_, i) => store.set(`u${i}`, { n: i })));
    for (let i = 0; i < 20; i++) expect(await store.get(`u${i}`)).toEqual({ n: i });
  });

  it('reports a corrupt file instead of overwriting it', async () => {
    await writeFile(path, '{not json');
    const store = createStore({ path, key });
    await expect(store.get('a')).rejects.toThrow(/corrupt/);
    await expect(store.set('a', {})).rejects.toThrow(/corrupt/);
    expect(await readFile(path, 'utf8')).toBe('{not json');
  });

  it('validates the key', () => {
    expect(() => parseKey('short')).toThrow();
    expect(parseKey(key.toString('base64'))).toHaveLength(32);
  });
});
