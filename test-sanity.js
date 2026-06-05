// Run with: node test-sanity.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

// ── chrome mock factory ───────────────────────────────────────────────────────
function makeMocks(initialSync = {}, initialLocal = {}) {
  const syncStore = JSON.parse(JSON.stringify(initialSync));
  const localStore = JSON.parse(JSON.stringify(initialLocal));

  const chrome = {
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
  return { chrome, syncStore, localStore };
}

// ── recordBannerKill from content.js ─────────────────────────────────────────
function makeRecordBannerKill(chrome) {
  function getTodayStr() {
    return new Date().toISOString().slice(0, 10);
  }
  return function recordBannerKill(domain) {
    const now = Date.now();
    const todayStr = getTodayStr();
    chrome.storage.sync.get(['cck_sites', 'cck_today', 'cck_daily'], data => {
      const sites = data.cck_sites || {};
      sites[domain] = (sites[domain] || 0) + 1;
      const prev = data.cck_today || { date: '', count: 0 };
      const todayCount = prev.date === todayStr ? prev.count + 1 : 1;
      const daily = data.cck_daily || {};
      daily[todayStr] = (daily[todayStr] || 0) + 1;
      const cutoff = new Date(now - 14 * 864e5).toISOString().slice(0, 10);
      Object.keys(daily).forEach(d => { if (d < cutoff) delete daily[d]; });
      chrome.storage.sync.set({
        cck_sites: sites,
        cck_today: { date: todayStr, count: todayCount },
        cck_daily: daily,
      });
    });
  };
}

// ── Test helpers ──────────────────────────────────────────────────────────────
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

// ─────────────────────────────────────────────────────────────────────────────
// 1. Unlimited site tracking
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n1. Unlimited site tracking\n');

{
  const { chrome, syncStore } = makeMocks({});
  const recordBannerKill = makeRecordBannerKill(chrome);

  const domains = Array.from({ length: 11 }, (_, i) => 'site' + (i + 1) + '.com');
  domains.forEach(d => recordBannerKill(d));

  test('all 11 sites tracked (no cap)', () => {
    const sites = syncStore['cck_sites'] || {};
    assert.strictEqual(Object.keys(sites).length, 11);
  });

  test('cck_sites_hidden is not set', () => {
    assert.ok(!syncStore['cck_sites_hidden']);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Full feature set
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n2. Full feature set\n');

{
  const { chrome, syncStore } = makeMocks({});
  const recordBannerKill = makeRecordBannerKill(chrome);

  const domains = Array.from({ length: 11 }, (_, i) => 'site' + (i + 1) + '.com');
  domains.forEach(d => recordBannerKill(d));

  test('11+ domains all saved (no limit)', () => {
    const sites = syncStore['cck_sites'] || {};
    assert.strictEqual(Object.keys(sites).length, 11);
  });

  // blockMode can be read/set
  chrome.storage.sync.set({ cck_blockMode: 'necessary' });
  test('cck_blockMode can be read back', () => {
    let mode;
    chrome.storage.sync.get(['cck_blockMode'], data => { mode = data.cck_blockMode; });
    assert.strictEqual(mode, 'necessary');
  });

  // Whitelist operations work
  chrome.storage.sync.set({ cck_whitelist: ['example.com'] });
  chrome.storage.sync.get(['cck_whitelist'], data => {
    const wl = data.cck_whitelist || [];
    const updated = [...wl, 'another.com'];
    chrome.storage.sync.set({ cck_whitelist: updated });
  });

  test('whitelist operations work', () => {
    const wl = syncStore['cck_whitelist'] || [];
    assert.ok(wl.includes('example.com'), 'example.com should be in whitelist');
    assert.ok(wl.includes('another.com'), 'another.com should be in whitelist');
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Default state — graceful defaults
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n3. Default state — graceful defaults\n');

{
  const { chrome } = makeMocks({});

  test('whitelist read returns empty array (no throw)', () => {
    let wl;
    let threw = false;
    try {
      chrome.storage.sync.get(['cck_whitelist'], data => {
        wl = data['cck_whitelist'] || [];
      });
    } catch (e) {
      threw = true;
    }
    assert.ok(!threw, 'should not throw');
    assert.deepStrictEqual(wl, []);
  });

  test('blockMode read returns "reject" by default (no throw)', () => {
    let mode;
    let threw = false;
    try {
      chrome.storage.sync.get(['cck_blockMode'], data => {
        mode = data['cck_blockMode'] || 'reject';
      });
    } catch (e) {
      threw = true;
    }
    assert.ok(!threw, 'should not throw');
    assert.strictEqual(mode, 'reject');
  });

  test('enabled defaults to true when not set (no throw)', () => {
    let enabled;
    let threw = false;
    try {
      chrome.storage.sync.get(['cck_enabled'], data => {
        enabled = data['cck_enabled'] !== false;
      });
    } catch (e) {
      threw = true;
    }
    assert.ok(!threw, 'should not throw');
    assert.strictEqual(enabled, true);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Storage size check
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n4. Storage size check\n');

{
  const sites = {};
  for (let i = 1; i <= 50; i++) {
    sites['domain' + i + '.com'] = 999;
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const daily = {};
  for (let i = 0; i < 14; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    daily[d.toISOString().slice(0, 10)] = 100;
  }

  const syncPayload = {
    cck_enabled: true,
    cck_sites: sites,
    cck_today: { date: todayStr, count: 500 },
    cck_daily: daily,
    cck_unknown: {},
    cck_whitelist: [],
    cck_blockMode: 'reject',
    cck_blockModeOverrides: {},
  };

  const json = JSON.stringify(syncPayload);
  const byteLen = Buffer.byteLength(json, 'utf8');

  test('sync payload with 50 domains < 100KB', () => {
    assert.ok(byteLen < 100 * 1024, 'payload is ' + byteLen + ' bytes, expected < ' + (100 * 1024));
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. manifest.json permissions check
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n5. manifest.json permissions check\n');

{
  const manifestPath = path.join(__dirname, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const perms = manifest.permissions || [];

  test('manifest includes "storage" permission', () => {
    assert.ok(perms.includes('storage'), 'missing "storage"');
  });

  test('manifest includes "tabs" permission', () => {
    assert.ok(perms.includes('tabs'), 'missing "tabs"');
  });

  test('manifest includes "alarms" permission', () => {
    assert.ok(perms.includes('alarms'), 'missing "alarms"');
  });

  test('manifest includes "activeTab" permission', () => {
    assert.ok(perms.includes('activeTab'), 'missing "activeTab"');
  });

  test('manifest has background service_worker', () => {
    assert.ok(manifest.background && manifest.background.service_worker, 'missing background service_worker');
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Summary
// ─────────────────────────────────────────────────────────────────────────────
const summary = failed === 0
  ? '\nAll ' + passed + ' tests passed.'
  : '\n' + failed + ' test(s) FAILED, ' + passed + ' passed.';
console.log(summary);
if (failed > 0) process.exit(1);
