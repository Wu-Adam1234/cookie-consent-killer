// Run with: node test.js
'use strict';
const assert = require('assert');

// ── Mock chrome.storage with separate sync and local backing stores ──────────
const syncStore = {};
const localStore = {};

global.chrome = {
  storage: {
    sync: {
      get(keys, cb) {
        const result = {};
        (Array.isArray(keys) ? keys : [keys]).forEach(k => {
          if (k in syncStore) result[k] = JSON.parse(JSON.stringify(syncStore[k]));
        });
        cb(result);
      },
      set(obj, cb) {
        Object.keys(obj).forEach(k => {
          syncStore[k] = JSON.parse(JSON.stringify(obj[k]));
        });
        if (cb) cb();
      },
    },
    local: {
      get(keys, cb) {
        const result = {};
        (Array.isArray(keys) ? keys : [keys]).forEach(k => {
          if (k in localStore) result[k] = JSON.parse(JSON.stringify(localStore[k]));
        });
        cb(result);
      },
      set(obj, cb) {
        Object.keys(obj).forEach(k => {
          localStore[k] = JSON.parse(JSON.stringify(obj[k]));
        });
        if (cb) cb();
      },
    },
    onChanged: { addListener() {} },
  },
};

// ── Replicated from content.js (sync + plain number format) ──────────────────
function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

function recordBannerKill(domain) {
  const now = Date.now();
  const todayStr = getTodayStr();
  chrome.storage.sync.get(['cck_sites', 'cck_today', 'cck_daily'], data => {
    const sites = data.cck_sites || {};
    sites[domain] = (sites[domain] || 0) + 1;

    const prev = data.cck_today || { date: '', count: 0 };
    const todayCount = prev.date === todayStr ? prev.count + 1 : 1;

    const daily = data.cck_daily || {};
    daily[todayStr] = (daily[todayStr] || 0) + 1;
    // Prune entries older than 14 days.
    const cutoff = new Date(now - 14 * 864e5).toISOString().slice(0, 10);
    Object.keys(daily).forEach(d => { if (d < cutoff) delete daily[d]; });

    chrome.storage.sync.set({
      cck_sites: sites,
      cck_today: { date: todayStr, count: todayCount },
      cck_daily: daily,
    });
  });
}

// ── Replicated from popup.js ─────────────────────────────────────────────────
function computeStats(data) {
  const todayStr = getTodayStr();
  const sites   = data.cck_sites   || {};
  const unknown = data.cck_unknown || {};
  const today   = data.cck_today   || { date: '', count: 0 };

  const todayCount = today.date === todayStr ? today.count : 0;
  const allTime    = Object.values(sites).reduce((s, r) => s + (typeof r === 'number' ? r : r.count), 0);
  const siteRows   = Object.entries(sites).sort((a, b) => {
    const bv = typeof b[1] === 'number' ? b[1] : b[1].count;
    const av = typeof a[1] === 'number' ? a[1] : a[1].count;
    return bv - av;
  }).slice(0, 6);
  const unknownDomains = Object.keys(unknown);

  return { todayCount, allTime, siteRows, unknownDomains };
}

// ── Test helpers ─────────────────────────────────────────────────────────────
let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  ✓ ' + name);
    passed++;
  } catch (e) {
    console.error('  ✗ ' + name);
    console.error('    ' + e.message);
    failed++;
  }
}

// ── Scenario: 5 dismissals across 3 domains ──────────────────────────────────
// bbc.com ×2, theguardian.com ×2, cnn.com ×1
const dismissals = [
  'bbc.com',
  'theguardian.com',
  'bbc.com',
  'cnn.com',
  'theguardian.com',
];

dismissals.forEach(domain => recordBannerKill(domain));

// ── Assertions ────────────────────────────────────────────────────────────────
chrome.storage.sync.get(['cck_sites', 'cck_unknown', 'cck_today'], data => {
  const { todayCount, allTime, siteRows, unknownDomains } = computeStats(data);
  const counts = Object.fromEntries(siteRows.map(([d, r]) => [d, typeof r === 'number' ? r : r.count]));

  console.log('\nStorage snapshot:');
  console.log('  cck_today :', JSON.stringify(data.cck_today));
  console.log('  cck_sites :', JSON.stringify(data.cck_sites));
  console.log('');

  console.log('computeStats() results:');

  test('allTime === 5', () => assert.strictEqual(allTime, 5));
  test('todayCount === 5', () => assert.strictEqual(todayCount, 5));
  test('3 distinct domains in siteRows', () => assert.strictEqual(siteRows.length, 3));
  test('bbc.com count === 2', () => assert.strictEqual(counts['bbc.com'], 2));
  test('theguardian.com count === 2', () => assert.strictEqual(counts['theguardian.com'], 2));
  test('cnn.com count === 1', () => assert.strictEqual(counts['cnn.com'], 1));
  test('no unknown domains', () => assert.strictEqual(unknownDomains.length, 0));
  test('siteRows sorted by count desc (first >= last)', () => {
    const first = typeof siteRows[0][1] === 'number' ? siteRows[0][1] : siteRows[0][1].count;
    const last  = typeof siteRows[siteRows.length - 1][1] === 'number' ? siteRows[siteRows.length - 1][1] : siteRows[siteRows.length - 1][1].count;
    assert.ok(first >= last, 'expected descending order');
  });
  // Verify sync storage uses plain numbers (not objects)
  test('cck_sites uses plain numbers (bbc.com === 2)', () => {
    assert.strictEqual(syncStore['cck_sites']['bbc.com'], 2);
  });
  test('cck_sites uses plain numbers (not objects)', () => {
    assert.strictEqual(typeof syncStore['cck_sites']['bbc.com'], 'number');
  });

  const summary = failed === 0
    ? '\nAll ' + passed + ' tests passed.'
    : '\n' + failed + ' test(s) FAILED, ' + passed + ' passed.';
  console.log(summary);
  if (failed > 0) process.exit(1);
});
