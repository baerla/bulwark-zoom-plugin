#!/usr/bin/env node
// Bundle src/index.js to dist/index.js (CommonJS: the host evaluates it with
// `new Function(module, exports, require)`; React, the host API and the UI
// kit stay external). With --zip also write dist/zoom-meeting.zip holding
// manifest.json and index.js at its root, as the admin upload expects.
import { build } from 'esbuild';
import JSZip from 'jszip';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXTERNAL = ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', '@plugin-host', '@plugin-host/ui'];
// Fixed timestamp so rebuilding unchanged sources gives a byte-identical zip.
const ZIP_DATE = new Date('2026-01-01T00:00:00Z');
const toLf = (text) => text.replace(/\r\n/g, '\n');

const result = await build({
  entryPoints: [path.join(ROOT, 'src/index.js')],
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: 'es2020',
  charset: 'utf8',
  jsx: 'automatic',
  external: EXTERNAL,
  write: false,
  logLevel: 'warning',
  absWorkingDir: ROOT,
});
const code = toLf(Buffer.from(result.outputFiles[0].contents).toString('utf8'));
mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
writeFileSync(path.join(ROOT, 'dist/index.js'), code);
console.log(`dist/index.js  ${(code.length / 1024).toFixed(1)} KB`);

if (process.argv.includes('--zip')) {
  const manifest = toLf(readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const zip = new JSZip();
  zip.file('manifest.json', manifest, { date: ZIP_DATE });
  zip.file('index.js', code, { date: ZIP_DATE });
  const out = path.join(ROOT, 'dist/zoom-meeting.zip');
  writeFileSync(out, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } }));
  console.log('dist/zoom-meeting.zip');
}
