const STORAGE_KEY_ENABLED = 'cck_enabled';
const STORAGE_KEYS = ['cck_enabled', 'cck_sites', 'cck_today', 'cck_unknown', 'cck_whitelist'];

const toggle       = document.getElementById('enableToggle');
const toggleLabel  = document.querySelector('.toggle-label');
const dashboardBtn = document.getElementById('dashboardBtn');
const todayEl      = document.getElementById('popup-today');
const alltimeEl    = document.getElementById('popup-alltime');
const todayDelta   = document.getElementById('popup-today-delta');
const siteList     = document.getElementById('popup-site-list');
const unknownSect  = document.getElementById('popup-unknown-section');

function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

// Pure function — also used verbatim in test.js.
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

function renderStats(data) {
  const { todayCount, allTime, siteRows, unknownDomains } = computeStats(data);

  todayEl.textContent   = todayCount.toLocaleString();
  alltimeEl.textContent = allTime.toLocaleString();
  todayDelta.textContent = todayCount > 0 ? '+' + todayCount + ' today' : '—';

  // Site list
  siteList.innerHTML = '';
  if (siteRows.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'color:var(--muted);font-size:11px;padding:4px 2px';
    empty.textContent = 'No activity yet';
    siteList.appendChild(empty);
  } else {
    siteRows.forEach(([domain, rec]) => {
      const count = typeof rec === 'number' ? rec : rec.count;
      const item = document.createElement('div');
      item.className = 'site-item';
      const left = document.createElement('div');
      left.className = 'site-left';
      const dot = document.createElement('span');
      dot.className = 'site-dot';
      const name = document.createElement('span');
      name.className = 'site-domain';
      name.textContent = domain;
      left.appendChild(dot);
      left.appendChild(name);
      const countEl = document.createElement('span');
      countEl.className = 'site-count';
      countEl.textContent = count + '×';
      item.appendChild(left);
      item.appendChild(countEl);
      siteList.appendChild(item);
    });
  }

  // Unknown banners
  unknownSect.innerHTML = '';
  if (unknownDomains.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'color:var(--muted);font-size:11px;padding:4px 2px';
    empty.textContent = 'None detected';
    unknownSect.appendChild(empty);
  } else {
    unknownDomains.forEach(domain => {
      const item = document.createElement('div');
      item.className = 'unknown-item';
      const d = document.createElement('span');
      d.className = 'unknown-domain';
      d.textContent = domain;
      const badge = document.createElement('span');
      badge.className = 'badge-warn';
      badge.textContent = 'not in rules';
      item.appendChild(d);
      item.appendChild(badge);
      unknownSect.appendChild(item);
    });
  }
}

function applyToggle(enabled) {
  toggle.checked = enabled;
  toggleLabel.textContent = enabled ? 'ON' : 'OFF';
}

function setupWhitelistBtn(data) {
  const whitelistBtn = document.getElementById('whitelistBtn');
  if (!whitelistBtn) return;

  const wl = data['cck_whitelist'] || [];

  chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
    const tab = tabs && tabs[0];
    const domain = tab && tab.url ? new URL(tab.url).hostname.replace(/^www\./, '') : '';

    if (wl.includes(domain)) {
      whitelistBtn.textContent = '✓ Whitelisted — click to remove';
      whitelistBtn.className = 'btn-whitelist whitelisted';
    } else {
      whitelistBtn.textContent = 'Whitelist this site';
      whitelistBtn.className = 'btn-whitelist';
    }

    whitelistBtn.addEventListener('click', () => {
      chrome.storage.sync.get(['cck_whitelist'], d => {
        const current = d['cck_whitelist'] || [];
        let updated;
        if (current.includes(domain)) {
          updated = current.filter(x => x !== domain);
          whitelistBtn.textContent = 'Whitelist this site';
          whitelistBtn.className = 'btn-whitelist';
        } else {
          updated = [...current, domain];
          whitelistBtn.textContent = '✓ Whitelisted — click to remove';
          whitelistBtn.className = 'btn-whitelist whitelisted';
        }
        chrome.storage.sync.set({ cck_whitelist: updated });
      });
    });
  });
}

// Load everything on open.
chrome.storage.sync.get(STORAGE_KEYS, data => {
  applyToggle(data[STORAGE_KEY_ENABLED] !== false);
  renderStats(data);
  setupWhitelistBtn(data);
});

toggle.addEventListener('change', () => {
  chrome.storage.sync.set({ [STORAGE_KEY_ENABLED]: toggle.checked });
  applyToggle(toggle.checked);
});

dashboardBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
});

// Re-render when the content script records a kill.
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'sync') return;
  if ('cck_enabled' in changes) {
    applyToggle(changes.cck_enabled.newValue !== false);
  }
  if ('cck_sites' in changes || 'cck_unknown' in changes || 'cck_today' in changes) {
    chrome.storage.sync.get(STORAGE_KEYS, renderStats);
  }
});
