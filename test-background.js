// Run with: node test-background.js
'use strict';
const assert = require('assert');

// ── Mocks ─────────────────────────────────────────────────────────────────────
const localStore = {};

// Alarm listeners
const alarmListeners = [];
const installedListeners = [];

// Capture fetch calls
let fetchResponse = null; // set per test

global.fetch = async (url) => {
  if (!fetchResponse) throw new Error('fetch: no mock response set');
  return fetchResponse;
};

global.chrome = {
  alarms: {
    create(name, opts) {},
    onAlarm: {
      addListener(fn) { alarmListeners.push(fn); },
    },
  },
  runtime: {
    onInstalled: {
      addListener(fn) { installedListeners.push(fn); },
    },
  },
  storage: {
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
  },
};

// ── Load background.js ────────────────────────────────────────────────────────
require('./background.js');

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

async function testAsync(name, fn) {
  try {
    await fn();
    console.log('  ✓ ' + name);
    passed++;
  } catch (e) {
    console.error('  ✗ ' + name);
    console.error('    ' + e.message);
    failed++;
  }
}

console.log('\nBackground.js tests\n');

// ── Test 1: listeners were registered ────────────────────────────────────────
test('onInstalled listener registered', () => {
  assert.ok(installedListeners.length > 0, 'Expected at least one onInstalled listener');
});

test('onAlarm listener registered', () => {
  assert.ok(alarmListeners.length > 0, 'Expected at least one onAlarm listener');
});

// ── Test 2: valid JSON with rules array gets saved to local storage ───────────
async function runTest2() {
  // Clear store
  delete localStore['rules_remote'];
  delete localStore['rules_remote_ts'];

  const validRules = {
    rules: [{ banner: '.consent', reject: '.reject-btn' }],
    rejectTextPatterns: ['reject all'],
  };

  fetchResponse = {
    ok: true,
    json: async () => JSON.parse(JSON.stringify(validRules)),
  };

  // Fire onAlarm
  const alarmObj = { name: 'cck_rules_refresh' };
  for (const fn of alarmListeners) fn(alarmObj);

  // Wait for async fetch
  await new Promise(r => setTimeout(r, 50));

  test('valid JSON is saved to local rules_remote', () => {
    assert.ok(localStore['rules_remote'], 'rules_remote should be set');
    assert.deepStrictEqual(localStore['rules_remote'].rules, validRules.rules);
  });

  test('rules_remote_ts is set after valid fetch', () => {
    assert.ok(typeof localStore['rules_remote_ts'] === 'number', 'rules_remote_ts should be a number');
    assert.ok(localStore['rules_remote_ts'] > 0);
  });
}

// ── Test 3: invalid JSON (missing rules array) is rejected ───────────────────
async function runTest3() {
  delete localStore['rules_remote'];
  delete localStore['rules_remote_ts'];

  const invalidData = { notRules: 'bad' }; // no rules array

  fetchResponse = {
    ok: true,
    json: async () => invalidData,
  };

  const alarmObj = { name: 'cck_rules_refresh' };
  for (const fn of alarmListeners) fn(alarmObj);
  await new Promise(r => setTimeout(r, 50));

  test('invalid JSON (no rules array) is NOT saved', () => {
    assert.ok(!localStore['rules_remote'], 'rules_remote should NOT be set for invalid data');
  });
}

// ── Test 4: non-ok fetch response is ignored ─────────────────────────────────
async function runTest4() {
  delete localStore['rules_remote'];
  delete localStore['rules_remote_ts'];

  fetchResponse = {
    ok: false,
    json: async () => ({ rules: [] }),
  };

  const alarmObj = { name: 'cck_rules_refresh' };
  for (const fn of alarmListeners) fn(alarmObj);
  await new Promise(r => setTimeout(r, 50));

  test('non-ok fetch response does not save rules_remote', () => {
    assert.ok(!localStore['rules_remote'], 'rules_remote should NOT be set for non-ok response');
  });
}

// ── Test 5: other alarm names are ignored ────────────────────────────────────
async function runTest5() {
  delete localStore['rules_remote'];
  delete localStore['rules_remote_ts'];

  const validRules = { rules: [{ banner: '.x', reject: '.y' }] };
  fetchResponse = {
    ok: true,
    json: async () => validRules,
  };

  // Fire a DIFFERENT alarm name
  const alarmObj = { name: 'some_other_alarm' };
  for (const fn of alarmListeners) fn(alarmObj);
  await new Promise(r => setTimeout(r, 50));

  test('non-matching alarm name is ignored', () => {
    assert.ok(!localStore['rules_remote'], 'rules_remote should NOT be set for wrong alarm');
  });
}

// Run all async tests in sequence
(async () => {
  await runTest2();
  await runTest3();
  await runTest4();
  await runTest5();

  const summary = failed === 0
    ? '\nAll ' + passed + ' tests passed.'
    : '\n' + failed + ' test(s) FAILED, ' + passed + ' passed.';
  console.log(summary);
  if (failed > 0) process.exit(1);
})();
