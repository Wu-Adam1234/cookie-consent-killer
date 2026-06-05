(() => {
  const STORAGE_KEY_ENABLED = 'cck_enabled';
  const DEBOUNCE_MS = 300;

  let rules = null;
  let enabled = true;
  let whitelist = [];
  let blockMode = 'reject';
  let blockModeOverrides = {};
  let observer = null;
  let debounceTimer = null;

  async function loadRules() {
    const remoteData = await new Promise(resolve => {
      chrome.storage.local.get(['rules_remote'], data => resolve(data));
    });
    if (remoteData.rules_remote && Array.isArray(remoteData.rules_remote.rules)) {
      return remoteData.rules_remote;
    }
    const url = chrome.runtime.getURL('rules.json');
    const res = await fetch(url);
    return res.json();
  }

  function getStoredState() {
    return new Promise(resolve => {
      chrome.storage.sync.get([
        'cck_enabled',
        'cck_whitelist',
        'cck_blockMode',
        'cck_blockModeOverrides',
      ], data => {
        resolve({
          enabled: data['cck_enabled'] !== false,
          whitelist: data['cck_whitelist'] || [],
          blockMode: data['cck_blockMode'] || 'reject',
          blockModeOverrides: data['cck_blockModeOverrides'] || {},
        });
      });
    });
  }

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

  function recordUnknownBanner(domain) {
    chrome.storage.sync.get(['cck_unknown'], data => {
      const unknown = data.cck_unknown || {};
      unknown[domain] = (unknown[domain] || 0) + 1;
      chrome.storage.sync.set({ cck_unknown: unknown });
    });
  }

  // Click an element only if it is visible and in the DOM.
  function safeClick(el) {
    if (!el || !document.contains(el)) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    el.click();
    return true;
  }

  // Try each selector string (comma-separated) and return the first matching visible element.
  function queryVisible(selectorString) {
    const selectors = selectorString.split(',').map(s => s.trim()).filter(Boolean);
    for (const sel of selectors) {
      try {
        const els = document.querySelectorAll(sel);
        for (const el of els) {
          const style = window.getComputedStyle(el);
          if (style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0') {
            return el;
          }
        }
      } catch (_) {
        // Invalid selector — skip silently.
      }
    }
    return null;
  }

  // Last-resort: scan all buttons/links for text matching known reject phrases.
  function findRejectByText(bannerEl) {
    if (!rules?.rejectTextPatterns) return null;
    const patterns = rules.rejectTextPatterns.map(p => p.toLowerCase());
    const candidates = bannerEl
      ? bannerEl.querySelectorAll('button, a, [role="button"]')
      : document.querySelectorAll('button, a, [role="button"]');

    for (const el of candidates) {
      const text = (el.innerText || el.textContent || '').trim().toLowerCase();
      if (patterns.some(p => text.includes(p))) {
        return el;
      }
    }
    return null;
  }

  function findNecessaryBtn(bannerEl) {
    const patterns = ['necessary only', 'essential only', 'necessary cookies', 'functional only', 'only functional', 'accept necessary', 'accept essential'];
    const candidates = bannerEl
      ? bannerEl.querySelectorAll('button, a, [role="button"]')
      : document.querySelectorAll('button, a, [role="button"]');
    for (const el of candidates) {
      const text = (el.innerText || el.textContent || '').trim().toLowerCase();
      if (patterns.some(p => text.includes(p))) {
        return el;
      }
    }
    return null;
  }

  function findCloseBtn(bannerEl) {
    const sel = '[aria-label*="close" i], [aria-label*="dismiss" i], .close-btn, .close-button, [class*="close"][role="button"]';
    const root = bannerEl || document;
    try {
      const els = root.querySelectorAll(sel);
      for (const el of els) {
        return el;
      }
    } catch (_) {}
    // Text scan for close symbols
    const closeTexts = ['×', '✕', '✗', 'close', 'dismiss'];
    const candidates = bannerEl
      ? bannerEl.querySelectorAll('button, a, [role="button"]')
      : document.querySelectorAll('button, a, [role="button"]');
    for (const el of candidates) {
      const text = (el.innerText || el.textContent || '').trim().toLowerCase();
      if (closeTexts.some(p => text === p || text.includes(p))) {
        return el;
      }
    }
    return null;
  }

  function tryKillBanners() {
    if (!rules || !enabled) return;

    const domain = location.hostname.replace(/^www\./, '');
    if (whitelist.includes(domain)) return;

    const effectiveMode = blockModeOverrides[domain] || blockMode || 'reject';

    let killed = false;
    let unhandled = false;

    for (const rule of rules.rules) {
      const banner = queryVisible(rule.banner);
      if (!banner) continue;

      let clicked = false;

      if (effectiveMode === 'necessary') {
        const necessaryBtn = findNecessaryBtn(banner);
        if (necessaryBtn && safeClick(necessaryBtn)) {
          killed = true;
          clicked = true;
        }
      } else if (effectiveMode === 'close') {
        const closeBtn = findCloseBtn(banner);
        if (closeBtn && safeClick(closeBtn)) {
          killed = true;
          clicked = true;
        }
      }

      if (!clicked) {
        // Fall back to reject behavior
        const rejectBtn = queryVisible(rule.reject);
        if (rejectBtn && safeClick(rejectBtn)) {
          killed = true;
          continue;
        }

        const textBtn = findRejectByText(banner);
        if (textBtn && safeClick(textBtn)) {
          killed = true;
        } else {
          // Banner found but no reject button — record as unknown.
          unhandled = true;
        }
      }
    }

    // Global text-based sweep for banners not covered by named rules.
    const globalTextBtn = findRejectByText(null);
    if (globalTextBtn && safeClick(globalTextBtn)) {
      killed = true;
    }

    if (killed) {
      recordBannerKill(domain);
    } else if (unhandled) {
      recordUnknownBanner(domain);
    }
  }

  function scheduleKill() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(tryKillBanners, DEBOUNCE_MS);
  }

  function startObserver() {
    if (observer) return;
    observer = new MutationObserver(mutations => {
      const hasAddedNodes = mutations.some(m => m.addedNodes.length > 0);
      if (hasAddedNodes) scheduleKill();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  function stopObserver() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'sync') return;
    if (STORAGE_KEY_ENABLED in changes) {
      enabled = changes[STORAGE_KEY_ENABLED].newValue !== false;
      if (enabled) {
        startObserver();
        tryKillBanners();
      } else {
        stopObserver();
      }
    }
  });

  async function init() {
    const state = await getStoredState();
    enabled = state.enabled;
    whitelist = state.whitelist;
    blockMode = state.blockMode;
    blockModeOverrides = state.blockModeOverrides;
    rules = await loadRules();
    if (!enabled) return;
    tryKillBanners();
    startObserver();
  }

  init();
})();
