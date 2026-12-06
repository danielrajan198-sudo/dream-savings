#!/usr/bin/env node
/*
 * Stamps sw.js with a BUILD id = hash of every precached file + the service-worker logic.
 * Any change to an app file changes the id, which makes phones download and offer the update.
 *
 *   node tools/stamp.js            write the new id into sw.js
 *   node tools/stamp.js --check    exit 1 if sw.js is out of date (used by tests/sw.test.js)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const swPath = path.join(root, 'sw.js');
const BUILD_LINE = /^const BUILD = '[^']*';$/m;

function precacheList(src) {
  const m = /const PRECACHE = (\[[\s\S]*?\]);/.exec(src);
  if (!m) throw new Error('PRECACHE list not found in sw.js');
  return JSON.parse(m[1]);
}

function compute(src) {
  const normalized = src.replace(BUILD_LINE, "const BUILD = '';");
  const h = crypto.createHash('sha256');
  h.update(normalized);
  for (const rel of precacheList(src).filter((p) => p !== './').sort()) {
    h.update('\0' + rel + '\0');
    h.update(fs.readFileSync(path.join(root, rel)));
  }
  return h.digest('hex').slice(0, 12);
}

function current(src) { const m = /^const BUILD = '([^']*)';$/m.exec(src); return m ? m[1] : null; }

module.exports = { compute, current, precacheList };

if (require.main === module) {
  const src = fs.readFileSync(swPath, 'utf8');
  const want = compute(src);
  if (process.argv.includes('--check')) {
    if (current(src) !== want) { console.error('sw.js is out of date (BUILD ' + current(src) + ' != ' + want + '). Run: node tools/stamp.js'); process.exit(1); }
    console.log('sw.js BUILD is up to date (' + want + ')');
  } else {
    fs.writeFileSync(swPath, src.replace(BUILD_LINE, "const BUILD = '" + want + "';"));
    console.log('sw.js stamped: BUILD ' + want);
  }
}
