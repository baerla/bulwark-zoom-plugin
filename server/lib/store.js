import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

/** Parses TOKEN_ENCRYPTION_KEY (base64, exactly 32 bytes). Throws otherwise. */
export function parseKey(value) {
  const key = Buffer.from(value || '', 'base64');
  if (key.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEY must be 32 bytes, base64 encoded');
  return key;
}

function encrypt(key, obj) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()]);
  return { iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ct: ct.toString('base64') };
}

function decrypt(key, rec) {
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(rec.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(rec.tag, 'base64'));
  const pt = Buffer.concat([decipher.update(Buffer.from(rec.ct, 'base64')), decipher.final()]);
  return JSON.parse(pt.toString('utf8'));
}

/**
 * Encrypted per-user token store backed by one JSON file. Writes are
 * serialized and atomic (temp file + rename).
 */
export function createStore({ path, key }) {
  let chain = Promise.resolve();

  async function load() {
    let text;
    try {
      text = await readFile(path, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return {};
      throw err;
    }
    try {
      const data = JSON.parse(text);
      return data && typeof data === 'object' ? data : {};
    } catch {
      throw new Error('Token store file is corrupt');
    }
  }

  async function save(data) {
    await mkdir(dirname(path), { recursive: true });
    const tmp = `${path}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(data), { mode: 0o600 });
    await rename(tmp, path);
  }

  function serialized(fn) {
    const run = chain.then(fn);
    chain = run.catch(() => {});
    return run;
  }

  return {
    /** Returns the stored tokens or null (also null if the record cannot be decrypted). */
    get(sub) {
      return serialized(async () => {
        const rec = (await load())[sub];
        if (!rec) return null;
        try {
          return decrypt(key, rec);
        } catch {
          return null;
        }
      });
    },
    set(sub, tokens) {
      return serialized(async () => {
        const data = await load();
        data[sub] = encrypt(key, tokens);
        await save(data);
      });
    },
    delete(sub) {
      return serialized(async () => {
        const data = await load();
        if (!(sub in data)) return;
        delete data[sub];
        await save(data);
      });
    },
  };
}
