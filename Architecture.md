---
title: Architecture
tags:
  - project/cookie-consent-killer
  - architecture
  - technical
created: 2026-06-04
---

# Architecture

Technical deep-dive into how [[Cookie Consent Killer]] works.

## Extension Flow

```mermaid
graph TD
    A[Page loads] --> B[content.js injects]
    B --> C[getStoredState]
    C --> D{enabled?}
    D -->|no| E[exit]
    D -->|yes| F[loadRules]
    F --> G{remote rules cached?}
    G -->|yes| H[use remote rules]
    G -->|no| I[use bundled rules.json]
    H --> J[tryKillBanners]
    I --> J
    J --> K[MutationObserver watches DOM]
    K -->|new nodes added| J
```

## Files & Responsibilities

### `content.js`

Injected into every page at `document_idle`. Wrapped in an IIFE to avoid polluting global scope.

**Key functions:**

| Function | What it does |
|---|---|
| `init()` | Loads state + rules, starts observer |
| `loadRules()` | Returns remote rules if cached, else falls back to bundled `rules.json` |
| `getStoredState()` | Reads `cck_enabled`, `cck_whitelist`, `cck_blockMode`, `cck_blockModeOverrides` from sync storage |
| `tryKillBanners()` | Main loop — iterates rules, finds banner elements, clicks dismiss buttons |
| `recordBannerKill(domain)` | Writes kill to `cck_sites`, `cck_today`, `cck_daily` in sync storage |
| `recordUnknownBanner(domain)` | Writes to `cck_unknown` when banner detected but no button found |
| `safeClick(el)` | Only clicks if element is visible and in DOM |
| `queryVisible(selectorString)` | Tries comma-separated selectors, returns first visible match |
| `findRejectByText(bannerEl)` | Text-pattern scan using `rules.rejectTextPatterns` |
| `findNecessaryBtn(bannerEl)` | Looks for "necessary only" / "essential only" text |
| `findCloseBtn(bannerEl)` | Looks for close symbols / aria-labels |

### `background.js`

Service worker. Registers an alarm (`cck_rules_refresh`) that fires every 360 minutes. On each alarm (and on install), fetches the remote rules JSON from GitHub and saves it to `chrome.storage.local`.

### `popup.js` / `popup.html`

Loaded when the user clicks the extension icon. Reads from `chrome.storage.sync` and renders:
- Today's count + all-time count
- Site list (last 6 domains cleaned today)
- Unknown banners
- Whitelist toggle for the current tab

### `dashboard.js` / `dashboard.html`

Full-page dashboard opened from the popup. Renders:
- 4 stat cards (today, all-time, sites covered, unknown banners)
- 14-day activity bar chart
- Complete site table
- Unknown banners panel
- Whitelist manager
- Block mode selector with per-domain overrides

## Rules Format

`rules.json` has this shape:

```json
{
  "rules": [
    {
      "banner": ".cc-banner, #cookie-notice",
      "reject": ".cc-btn-reject, .reject-all"
    }
  ],
  "rejectTextPatterns": [
    "reject all",
    "decline all",
    "refuse all"
  ]
}
```

- **`banner`** — comma-separated CSS selectors that match the consent dialog container
- **`reject`** — comma-separated CSS selectors for the reject/decline button inside the banner
- **`rejectTextPatterns`** — text substrings used for the global text-scan fallback

## Block Mode

Stored in `cck_blockMode` (sync). Three values:

| Mode | Behaviour |
|---|---|
| `reject` | Click the reject/decline button (default) |
| `necessary` | Click "necessary only" / "essential only" buttons |
| `close` | Click a close/dismiss button without making a cookie choice |

Per-domain overrides stored in `cck_blockModeOverrides` (object: `{ "cnn.com": "necessary" }`).

## Storage Schema

All data in `chrome.storage.sync` unless noted.

| Key | Type | Description |
|---|---|---|
| `cck_enabled` | boolean | Global on/off toggle |
| `cck_sites` | `{ [domain]: number }` | Lifetime kill counts per domain |
| `cck_today` | `{ date: string, count: number }` | Today's kill count |
| `cck_daily` | `{ [YYYY-MM-DD]: number }` | Daily counts for last 14 days |
| `cck_unknown` | `{ [domain]: number }` | Domains with detected but unhandled banners |
| `cck_whitelist` | `string[]` | Domains to skip entirely |
| `cck_blockMode` | `"reject" \| "necessary" \| "close"` | Global block mode |
| `cck_blockModeOverrides` | `{ [domain]: string }` | Per-domain mode overrides |
| `rules_remote` *(local)* | object | Cached remote rules JSON |
| `rules_remote_ts` *(local)* | number | Timestamp of last remote fetch |

## Manifest Permissions

```json
"permissions": ["storage", "alarms", "tabs", "activeTab"]
```

| Permission | Why needed |
|---|---|
| `storage` | Read/write all extension state |
| `alarms` | Schedule remote rules refresh every 6 hours |
| `tabs` | Open dashboard tab; query active tab for whitelist |
| `activeTab` | Read current tab URL to show whitelist state in popup |
| `host_permissions: <all_urls>` | Inject content script on every page |
