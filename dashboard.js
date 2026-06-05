const STORAGE_KEY_ENABLED = 'cck_enabled';
const STORAGE_KEYS = [
  'cck_enabled', 'cck_sites', 'cck_today', 'cck_unknown', 'cck_daily',
  'cck_whitelist', 'cck_blockMode', 'cck_blockModeOverrides',
];

const enableToggle = document.getElementById('enableToggle');
const toggleLbl    = document.getElementById('toggle-lbl');

function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

function applyState(enabled) {
  enableToggle.checked = enabled;
  toggleLbl.textContent = enabled ? 'ENABLED' : 'PAUSED';
}

function renderStats(data) {
  const todayStr = getTodayStr();
  const sites    = data.cck_sites   || {};
  const unknown  = data.cck_unknown || {};
  const today    = data.cck_today   || { date: '', count: 0 };

  const todayCount   = today.date === todayStr ? today.count : 0;
  const allTime      = Object.values(sites).reduce((s, r) => s + (typeof r === 'number' ? r : r.count), 0);
  const unknownCount = Object.keys(unknown).length;
  const sortedSites  = Object.entries(sites).sort((a, b) => {
    const bv = typeof b[1] === 'number' ? b[1] : b[1].count;
    const av = typeof a[1] === 'number' ? a[1] : a[1].count;
    return bv - av;
  });

  // Stat cards
  document.getElementById('dash-today').textContent         = todayCount.toLocaleString();
  document.getElementById('dash-today-delta').textContent   = todayCount > 0 ? '+' + todayCount + ' today' : '—';
  document.getElementById('dash-alltime').textContent       = allTime.toLocaleString();
  document.getElementById('dash-unknown-count').textContent = unknownCount.toLocaleString();

  // Site table
  const tbody = document.getElementById('site-tbody');
  tbody.innerHTML = '';
  const maxCount = sortedSites.length > 0
    ? (typeof sortedSites[0][1] === 'number' ? sortedSites[0][1] : sortedSites[0][1].count)
    : 1;

  if (sortedSites.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 4;
    td.style.cssText = 'color:var(--muted);font-size:12px;padding:16px 20px';
    td.textContent = 'No banners blocked yet';
    tr.appendChild(td);
    tbody.appendChild(tr);
  } else {
    sortedSites.forEach(([domain, rec]) => {
      const count = typeof rec === 'number' ? rec : rec.count;
      const pct = Math.round((count / maxCount) * 100);
      const tr = document.createElement('tr');
      tr.innerHTML =
        '<td><div class="domain-cell"><span class="domain-dot"></span><span class="domain-name">' + domain + '</span></div></td>' +
        '<td><span class="count-badge">' + count.toLocaleString() + '</span></td>' +
        '<td><div class="bar-wrap"><div class="bar-track"><div class="bar-fill green" style="width:' + pct + '%"></div></div></div></td>' +
        '<td><span class="last-seen">—</span></td>';
      tbody.appendChild(tr);
    });

  }

  // Unknown banners list
  const ul = document.getElementById('unknown-list');
  ul.innerHTML = '';
  const unknownEntries = Object.entries(unknown).sort((a, b) => {
    const bv = typeof b[1] === 'number' ? b[1] : b[1].count;
    const av = typeof a[1] === 'number' ? a[1] : a[1].count;
    return bv - av;
  });

  if (unknownEntries.length === 0) {
    const div = document.createElement('div');
    div.style.cssText = 'color:var(--muted);font-size:12px;padding:16px 20px';
    div.textContent = 'No unknown banners detected';
    ul.appendChild(div);
  } else {
    unknownEntries.forEach(([domain, rec]) => {
      const count = typeof rec === 'number' ? rec : rec.count;
      const div = document.createElement('div');
      div.className = 'unknown-item';
      div.innerHTML =
        '<div class="unknown-left">' +
          '<span class="unknown-domain">' + domain + '</span>' +
          '<span class="unknown-sub">detected banner, no rule matched · ' + count + '×</span>' +
        '</div>' +
        '<span class="badge badge-warn">unknown</span>';
      ul.appendChild(div);
    });
  }
}

function renderWhitelist(data) {
  const wlList = document.getElementById('whitelist-list');
  const wlCount = document.getElementById('whitelist-count');
  if (!wlList) return;

  const wl = data['cck_whitelist'] || [];

  if (wlCount) wlCount.textContent = wl.length + ' sites';

  wlList.innerHTML = '';

  if (wl.length === 0) {
    const div = document.createElement('div');
    div.style.cssText = 'color:var(--muted);font-size:12px;padding:16px 20px';
    div.textContent = 'No sites whitelisted yet';
    wlList.appendChild(div);
    return;
  }

  wl.forEach(domain => {
    const div = document.createElement('div');
    div.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:8px 20px;font-size:12px';
    const span = document.createElement('span');
    span.textContent = domain;
    const btn = document.createElement('button');
    btn.textContent = '×';
    btn.style.cssText = 'background:none;border:none;cursor:pointer;color:var(--muted);font-size:14px';
    btn.addEventListener('click', () => {
      chrome.storage.sync.get(['cck_whitelist'], d => {
        const updated = (d['cck_whitelist'] || []).filter(x => x !== domain);
        chrome.storage.sync.set({ cck_whitelist: updated }, () => {
          chrome.storage.sync.get(STORAGE_KEYS, fullData => {
            renderWhitelist(fullData);
          });
        });
      });
    });
    div.appendChild(span);
    div.appendChild(btn);
    wlList.appendChild(div);
  });
}

function renderBlockMode(data) {
  const currentMode = data['cck_blockMode'] || 'reject';
  const overrides = data['cck_blockModeOverrides'] || {};

  const btnsEl = document.getElementById('blockmode-btns');
  const overridesSection = document.getElementById('blockmode-overrides-section');
  const overridesList = document.getElementById('blockmode-overrides-list');

  if (!btnsEl) return;

  if (btnsEl) btnsEl.style.display = 'flex';
  if (overridesSection) overridesSection.style.display = '';

  // Mark active button
  if (btnsEl) {
    btnsEl.querySelectorAll('.mode-btn').forEach(btn => {
      if (btn.dataset.mode === currentMode) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    btnsEl.querySelectorAll('.mode-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        chrome.storage.sync.set({ cck_blockMode: btn.dataset.mode }, () => {
          chrome.storage.sync.get(STORAGE_KEYS, renderBlockMode);
        });
      });
    });
  }

  // Render overrides
  if (overridesList) {
    overridesList.innerHTML = '';
    const entries = Object.entries(overrides);
    if (entries.length === 0) {
      const div = document.createElement('div');
      div.style.cssText = 'color:var(--muted);font-size:11px;padding:4px 0';
      div.textContent = 'No per-domain overrides';
      overridesList.appendChild(div);
    } else {
      entries.forEach(([domain, mode]) => {
        const div = document.createElement('div');
        div.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:4px 0;font-size:11px';
        const span = document.createElement('span');
        span.textContent = domain + ' → ' + mode;
        const btn = document.createElement('button');
        btn.textContent = '×';
        btn.style.cssText = 'background:none;border:none;cursor:pointer;color:var(--muted)';
        btn.addEventListener('click', () => {
          chrome.storage.sync.get(['cck_blockModeOverrides'], d => {
            const updated = Object.assign({}, d['cck_blockModeOverrides'] || {});
            delete updated[domain];
            chrome.storage.sync.set({ cck_blockModeOverrides: updated }, () => {
              chrome.storage.sync.get(STORAGE_KEYS, renderBlockMode);
            });
          });
        });
        div.appendChild(span);
        div.appendChild(btn);
        overridesList.appendChild(div);
      });
    }
  }
}


const DAY_LETTER = ['S','M','T','W','T','F','S'];

function renderChart(data) {
  const daily = data.cck_daily || {};

  // Build an array of the last 14 dates ending today.
  const dates = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (13 - i));
    return d;
  });

  const vals   = dates.map(d => daily[d.toISOString().slice(0, 10)] || 0);
  const maxVal = Math.max(...vals, 1);
  const avg    = Math.round(vals.reduce((s, v) => s + v, 0) / 14);

  document.querySelector('.chart-panel .panel-meta').textContent = 'avg ' + avg + '/day';

  const chart = document.getElementById('chart');
  chart.innerHTML = '';
  dates.forEach((date, i) => {
    const isToday = i === dates.length - 1;
    const h = Math.max(Math.round((vals[i] / maxVal) * 76), 4);
    const col = document.createElement('div');
    col.className = 'bar-col';
    col.innerHTML =
      '<div class="bar-col-fill' + (isToday ? ' today' : '') + '" style="height:' + h + 'px" title="' + vals[i] + '"></div>' +
      '<div class="bar-day' + (isToday ? ' today' : '') + '">' + (isToday ? 'now' : DAY_LETTER[date.getDay()]) + '</div>';
    chart.appendChild(col);
  });
}

// Initial load.
chrome.storage.sync.get(STORAGE_KEYS, data => {
  applyState(data[STORAGE_KEY_ENABLED] !== false);
  renderStats(data);
  renderChart(data);
  renderWhitelist(data);
  renderBlockMode(data);
});

fetch(chrome.runtime.getURL('rules.json'))
  .then(r => r.json())
  .then(rulesData => {
    document.getElementById('dash-rules-count').textContent = rulesData.rules.length;
    // Check for remote rules timestamp
    chrome.storage.local.get(['rules_remote_ts'], tsData => {
      const el = document.getElementById('dash-rules-updated');
      if (!el) return;
      if (tsData.rules_remote_ts) {
        const minsAgo = Math.round((Date.now() - tsData.rules_remote_ts) / 60000);
        el.textContent = 'Last updated: ' + minsAgo + ' mins ago';
      } else {
        el.textContent = 'Using bundled rules';
      }
    });
  })
  .catch(() => {});

enableToggle.addEventListener('change', () => {
  chrome.storage.sync.set({ [STORAGE_KEY_ENABLED]: enableToggle.checked });
  applyState(enableToggle.checked);
});

// Live-update while dashboard is open.
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'sync') return;
  if ('cck_enabled' in changes) {
    applyState(changes.cck_enabled.newValue !== false);
  }
  if ('cck_sites' in changes || 'cck_unknown' in changes || 'cck_today' in changes || 'cck_daily' in changes) {
    chrome.storage.sync.get(STORAGE_KEYS, data => {
      renderStats(data);
      renderChart(data);
    });
  }
});
