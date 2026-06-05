// Isolated test for popup.js — run with: node test-popup.js
// Does NOT modify any extension files. Mocks chrome + document, then
// requires popup.js so it runs against those mocks, and asserts the
// DOM elements end up showing the right values.
'use strict';
const assert = require('assert');

// ── chrome mock with separate sync and local backing stores ───────────────────
const syncStore = {};
const localStore = {};

global.chrome = {
  storage: {
    sync: {
      get(keys, cb) {
        const out = {};
        (Array.isArray(keys) ? keys : [keys]).forEach(k => {
          if (k in syncStore) out[k] = JSON.parse(JSON.stringify(syncStore[k]));
        });
        cb(out);
      },
      set(obj, cb) {
        Object.keys(obj).forEach(k => { syncStore[k] = JSON.parse(JSON.stringify(obj[k])); });
        if (cb) cb();
      },
    },
    local: {
      get(keys, cb) {
        const out = {};
        (Array.isArray(keys) ? keys : [keys]).forEach(k => {
          if (k in localStore) out[k] = JSON.parse(JSON.stringify(localStore[k]));
        });
        cb(out);
      },
      set(obj, cb) {
        Object.keys(obj).forEach(k => { localStore[k] = JSON.parse(JSON.stringify(obj[k])); });
        if (cb) cb();
      },
    },
    onChanged: { addListener() {} },
  },
  runtime: { getURL: f => f },
  tabs: { create() {}, query(opts, cb) { cb([]); } },
};

// ── Minimal DOM mock ──────────────────────────────────────────────────────────
// Each element tracks the children appended to it so we can count rows.
function makeEl() {
  return {
    checked: false,
    textContent: '',
    innerHTML: '',
    _children: [],
    style: {},
    className: '',
    disabled: false,
    addEventListener() {},
    appendChild(child) { this._children.push(child); },
  };
}

// Keyed by the IDs popup.js calls getElementById with.
const elMap = {};
[
  'enableToggle',
  'popup-today',
  'popup-alltime',
  'popup-today-delta',
  'popup-site-list',
  'popup-unknown-section',
  'dashboardBtn',
  'whitelistBtn',
  'popup-plan-badge',
  'popup-support-link',
].forEach(id => { elMap[id] = makeEl(); });

global.document = {
  getElementById: id => elMap[id] || makeEl(),
  querySelector:  ()  => makeEl(),
  createElement:  ()  => makeEl(),
};

// ── Pre-populate storage: 5 dismissals across 3 domains (plain numbers) ───────
const todayStr = new Date().toISOString().slice(0, 10);
syncStore['cck_enabled'] = true;
syncStore['cck_sites'] = {
  'bbc.com':         2,
  'theguardian.com': 2,
  'cnn.com':         1,
};
syncStore['cck_today']   = { date: todayStr, count: 5 };
syncStore['cck_unknown'] = {};

// ── Load popup.js — executes immediately against our mocks ───────────────────
// chrome.storage.sync.get is synchronous in the mock, so by the time
// require() returns every element has already been updated.
require('./popup.js');

// ── Test runner ───────────────────────────────────────────────────────────────
let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  ✓  ' + name);
    passed++;
  } catch (e) {
    console.error('  ✗  ' + name);
    console.error('     ' + e.message);
    failed++;
  }
}

console.log('\nPopup read-back tests  (5 dismissals · 3 domains)\n');

test('"Blocked today" displays 5',
  () => assert.strictEqual(elMap['popup-today'].textContent, '5'));

test('"Blocked all time" displays 5',
  () => assert.strictEqual(elMap['popup-alltime'].textContent, '5'));

test('site list renders exactly 3 rows',
  () => assert.strictEqual(elMap['popup-site-list']._children.length, 3));

test('unknown section renders 1 child (empty-state message)',
  () => assert.strictEqual(elMap['popup-unknown-section']._children.length, 1));

test('toggle is checked (extension is enabled)',
  () => assert.strictEqual(elMap['enableToggle'].checked, true));

test('today delta is non-empty',
  () => assert.ok(elMap['popup-today-delta'].textContent.length > 0));

const summary = failed === 0
  ? '\nAll ' + passed + ' tests passed.'
  : '\n' + failed + ' test(s) FAILED, ' + passed + ' passed.';
console.log(summary);
if (failed > 0) process.exit(1);
