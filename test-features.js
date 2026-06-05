// Run with: node test-features.js
'use strict';
const assert = require('assert');

// ── Shared chrome mock factory ────────────────────────────────────────────────
function makeMocks(initialSync = {}, initialLocal = {}) {
  const syncStore = Object.assign({}, JSON.parse(JSON.stringify(initialSync)));
  const localStore = Object.assign({}, JSON.parse(JSON.stringify(initialLocal)));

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
    runtime: { getURL: f => f },
    tabs: { create() {}, query(opts, cb) { if (cb) cb([]); } },
  };
  return { chrome, syncStore, localStore };
}

// ── Replicated recordBannerKill from content.js ───────────────────────────────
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
// STEP 3: unlimited site tracking
// ─────────────────────────────────────────────────────────────────────────────
console.log('\nStep 3: unlimited site tracking\n');

{
  // 12 unique domains — all should be saved (no cap)
  const { chrome, syncStore } = makeMocks();
  const recordBannerKill = makeRecordBannerKill(chrome);

  const domains = Array.from({ length: 12 }, (_, i) => 'domain' + (i + 1) + '.com');
  domains.forEach(d => recordBannerKill(d));

  test('all 12 domains saved (no site cap)', () => {
    const sites = syncStore['cck_sites'] || {};
    assert.strictEqual(Object.keys(sites).length, 12);
  });

  test('cck_sites_hidden is not set', () => {
    assert.ok(!syncStore['cck_sites_hidden']);
  });
}

{
  // Existing domains always get count incremented
  const { chrome, syncStore } = makeMocks();
  const recordBannerKill = makeRecordBannerKill(chrome);

  const domains = Array.from({ length: 10 }, (_, i) => 'site' + (i + 1) + '.com');
  domains.forEach(d => recordBannerKill(d));

  recordBannerKill('site1.com');

  test('existing domain count increments on re-kill', () => {
    const sites = syncStore['cck_sites'] || {};
    assert.strictEqual(sites['site1.com'], 2);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 4: whitelist
// ─────────────────────────────────────────────────────────────────────────────
console.log('\nStep 4: whitelist\n');

// Simulate tryKillBanners whitelist check
function makeTryKillBanners(whitelist, onKill) {
  return function tryKillBanners(domain) {
    if (whitelist.includes(domain)) return 'whitelisted';
    onKill(domain);
    return 'killed';
  };
}

{
  const whitelist = ['bbc.com', 'theguardian.com'];
  const killed = [];
  const tryKillBanners = makeTryKillBanners(whitelist, d => killed.push(d));

  test('whitelisted domain returns early (not killed)', () => {
    const result = tryKillBanners('bbc.com');
    assert.strictEqual(result, 'whitelisted');
    assert.strictEqual(killed.length, 0);
  });

  test('non-whitelisted domain is killed', () => {
    const result = tryKillBanners('cnn.com');
    assert.strictEqual(result, 'killed');
    assert.ok(killed.includes('cnn.com'));
  });
}

{
  // Adding/removing from whitelist
  const { chrome, syncStore } = makeMocks({ cck_whitelist: ['bbc.com'] });

  // Toggle: add cnn.com
  chrome.storage.sync.get(['cck_whitelist'], d => {
    const current = d['cck_whitelist'] || [];
    const updated = [...current, 'cnn.com'];
    chrome.storage.sync.set({ cck_whitelist: updated });
  });

  test('adding domain to whitelist saves correctly', () => {
    const wl = syncStore['cck_whitelist'] || [];
    assert.ok(wl.includes('bbc.com'), 'bbc.com should still be in whitelist');
    assert.ok(wl.includes('cnn.com'), 'cnn.com should be added to whitelist');
    assert.strictEqual(wl.length, 2);
  });

  // Toggle: remove bbc.com
  chrome.storage.sync.get(['cck_whitelist'], d => {
    const current = d['cck_whitelist'] || [];
    const updated = current.filter(x => x !== 'bbc.com');
    chrome.storage.sync.set({ cck_whitelist: updated });
  });

  test('removing domain from whitelist saves correctly', () => {
    const wl = syncStore['cck_whitelist'] || [];
    assert.ok(!wl.includes('bbc.com'), 'bbc.com should be removed');
    assert.ok(wl.includes('cnn.com'), 'cnn.com should still be present');
    assert.strictEqual(wl.length, 1);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 5: block modes
// ─────────────────────────────────────────────────────────────────────────────
console.log('\nStep 5: block modes\n');

// Simulate the mode-selection logic from content.js
function resolveMode(blockMode, blockModeOverrides, domain) {
  return blockModeOverrides[domain] || blockMode || 'reject';
}

// Simulate button finding functions
function makeDocument(buttons) {
  return {
    querySelectorAll(sel) {
      // simplified mock: return all buttons
      return buttons;
    },
    contains() { return true; },
  };
}

function findRejectByText(bannerEl, rejectTextPatterns) {
  const patterns = rejectTextPatterns.map(p => p.toLowerCase());
  const candidates = bannerEl
    ? bannerEl.querySelectorAll('button')
    : [];
  for (const el of candidates) {
    const text = (el.textContent || '').trim().toLowerCase();
    if (patterns.some(p => text.includes(p))) return el;
  }
  return null;
}

function findNecessaryBtn(bannerEl) {
  const patterns = ['necessary only', 'essential only', 'necessary cookies', 'functional only', 'only functional', 'accept necessary', 'accept essential'];
  const candidates = bannerEl ? bannerEl.querySelectorAll('button') : [];
  for (const el of candidates) {
    const text = (el.textContent || '').trim().toLowerCase();
    if (patterns.some(p => text.includes(p))) return el;
  }
  return null;
}

function findCloseBtn(bannerEl) {
  const closeTexts = ['×', '✕', '✗', 'close', 'dismiss'];
  const candidates = bannerEl ? bannerEl.querySelectorAll('button') : [];
  for (const el of candidates) {
    const text = (el.textContent || '').trim().toLowerCase();
    if (closeTexts.some(p => text === p || text.includes(p))) return el;
  }
  return null;
}

{
  // 'reject' mode: should find reject button
  const mode = resolveMode('reject', {}, 'bbc.com');
  test('reject mode resolves to "reject"', () => {
    assert.strictEqual(mode, 'reject');
  });

  const banner = {
    querySelectorAll() {
      return [
        { textContent: 'Reject All', click() {} },
        { textContent: 'Accept All', click() {} },
      ];
    }
  };
  const rejectBtn = findRejectByText(banner, ['reject all', 'reject cookies']);
  test('reject mode: findRejectByText finds "Reject All" button', () => {
    assert.ok(rejectBtn, 'should find reject button');
    assert.strictEqual(rejectBtn.textContent, 'Reject All');
  });
}

{
  // 'necessary' mode: should find necessary button first
  const mode = resolveMode('necessary', {}, 'bbc.com');
  test('necessary mode resolves to "necessary"', () => {
    assert.strictEqual(mode, 'necessary');
  });

  const banner = {
    querySelectorAll() {
      return [
        { textContent: 'Accept Necessary', click() {} },
        { textContent: 'Accept All', click() {} },
      ];
    }
  };
  const necessaryBtn = findNecessaryBtn(banner);
  test('necessary mode: findNecessaryBtn finds "Accept Necessary" button', () => {
    assert.ok(necessaryBtn, 'should find necessary button');
    assert.strictEqual(necessaryBtn.textContent, 'Accept Necessary');
  });
}

{
  // 'close' mode: should find close button first
  const mode = resolveMode('close', {}, 'bbc.com');
  test('close mode resolves to "close"', () => {
    assert.strictEqual(mode, 'close');
  });

  const banner = {
    querySelectorAll() {
      return [
        { textContent: '×', click() {} },
        { textContent: 'Accept All', click() {} },
      ];
    }
  };
  const closeBtn = findCloseBtn(banner);
  test('close mode: findCloseBtn finds "×" button', () => {
    assert.ok(closeBtn, 'should find close button');
    assert.strictEqual(closeBtn.textContent, '×');
  });
}

{
  // Domain override overrides global mode
  const overrides = { 'cnn.com': 'necessary' };
  const globalMode = 'reject';

  test('domain override for cnn.com returns "necessary" even when global is "reject"', () => {
    const mode = resolveMode(globalMode, overrides, 'cnn.com');
    assert.strictEqual(mode, 'necessary');
  });

  test('domain without override uses global mode', () => {
    const mode = resolveMode(globalMode, overrides, 'bbc.com');
    assert.strictEqual(mode, 'reject');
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
