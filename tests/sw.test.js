// Run with:  node tests/sw.test.js
// Guards the offline setup: a wrong path in the precache list would make the service worker fail to install.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const stamp = require('../tools/stamp.js');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let passed = 0;
function t(name, fn) { fn(); passed++; console.log('ok  -', name); }

const sw = read('sw.js');
const precache = stamp.precacheList(sw);
const html = read('index.html');
const manifest = JSON.parse(read('manifest.webmanifest'));

function pngSize(rel) {
  const d = fs.readFileSync(path.join(root, rel));
  assert.strictEqual(d.slice(1, 4).toString(), 'PNG', rel + ' is not a PNG');
  return [d.readUInt32BE(16), d.readUInt32BE(20)];
}

t('every file in the precache list exists', () => {
  precache.filter((p) => p !== './').forEach((p) => assert.ok(fs.existsSync(path.join(root, p)), 'missing: ' + p));
});
t('precache list has no duplicates and only relative paths', () => {
  assert.strictEqual(new Set(precache).size, precache.length);
  precache.forEach((p) => assert.ok(!/^(\/|https?:)/.test(p), 'must be relative: ' + p));
});
t('every script, stylesheet, icon and manifest used by index.html is precached', () => {
  const refs = [];
  html.replace(/(?:src|href)="([^"#]+)"/g, (_, u) => { refs.push(u); });
  const local = refs.filter((u) => !/^(https?:|data:|\/\/)/.test(u));
  assert.ok(local.length >= 15);
  local.forEach((u) => assert.ok(precache.includes(u), 'not precached (would fail offline): ' + u));
});
t('index.html uses only relative URLs (works under /dream-savings/ on GitHub Pages)', () => {
  const bad = [];
  html.replace(/(?:src|href)="([^"]+)"/g, (_, u) => { if (/^\/[^/]/.test(u)) bad.push(u); });
  assert.deepStrictEqual(bad, []);
  assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(html), 'no external resources');
});
t('index.html references the manifest and icons', () => {
  assert.ok(/rel="manifest" href="manifest.webmanifest"/.test(html));
  assert.ok(/rel="apple-touch-icon"/.test(html));
  assert.ok(/name="theme-color" content="#0F3D2E"/.test(html));
});
t('manifest has the fields Android needs for installation', () => {
  assert.strictEqual(manifest.name, 'Dream Savings');
  assert.ok(manifest.short_name);
  assert.strictEqual(manifest.display, 'standalone');
  assert.strictEqual(manifest.start_url, './');
  assert.strictEqual(manifest.scope, './');
  assert.strictEqual(manifest.theme_color, '#0F3D2E');
  assert.strictEqual(manifest.background_color, '#F5F2EA');
  const has = (size, purpose) => manifest.icons.some((i) => i.sizes === size && i.purpose === purpose && i.type === 'image/png');
  assert.ok(has('192x192', 'any') && has('512x512', 'any'), 'needs 192 and 512 icons');
  assert.ok(has('512x512', 'maskable'), 'needs a maskable icon');
});
t('every manifest icon exists, is precached and really has the declared size', () => {
  manifest.icons.forEach((i) => {
    assert.ok(precache.includes(i.src), i.src + ' not precached');
    const [w, h] = pngSize(i.src);
    assert.strictEqual(w + 'x' + h, i.sizes, i.src);
  });
  assert.deepStrictEqual(pngSize('icons/apple-touch-icon.png'), [180, 180]);
});
t('service worker never caches financial data and never skips waiting on its own', () => {
  const code = sw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, ''); // comments removed
  assert.ok(!/indexedDB/i.test(code), 'sw must not touch IndexedDB');
  assert.ok(!/cache\.put\(|\.put\(/.test(code), 'nothing may be cached on the fly');
  assert.strictEqual((code.match(/addAll\(/g) || []).length, 1, 'only the fixed precache list is cached');
  const installBlock = /addEventListener\('install'[\s\S]*?\n\}\);/.exec(code)[0];
  assert.ok(!/skipWaiting\(\)/.test(installBlock), 'no automatic skipWaiting on install');
  assert.ok(/type === 'SKIP_WAITING'/.test(code), 'skipWaiting only on the explicit Update message');
});
t('sw.js BUILD stamp matches the current files (run `node tools/stamp.js` if this fails)', () => {
  assert.strictEqual(stamp.current(sw), stamp.compute(sw));
  assert.notStrictEqual(stamp.current(sw), 'unstamped');
});
t('no backup files or private data in the project folder', () => {
  const bad = [];
  (function walk(d) {
    fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
      if (e.name === '.git' || e.name === 'node_modules') return;
      const p = path.join(d, e.name);
      if (e.isDirectory()) return walk(p);
      if (/backup.*\.json$/i.test(e.name) || /\.(env|pem|key)$/i.test(e.name) || e.name === '.env') bad.push(p);
    });
  })(root);
  assert.deepStrictEqual(bad, []);
});

console.log('\nAll ' + passed + ' service-worker/PWA checks passed.');
