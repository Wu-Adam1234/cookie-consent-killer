---
title: Cookie Consent Killer
tags:
  - project
  - browser-extension
  - chrome
aliases:
  - CCK
  - cck
created: 2026-06-04
status: active
---

# Cookie Consent Killer

A Chrome (MV3) browser extension that automatically rejects cookie consent banners on every site you visit — so you never have to click "Reject All" yourself.

> [!info] Project Location
> `/Users/adamwu/Documents/cookie-consent-killer`

## What It Does

- Runs a content script on every page at `document_idle`
- Matches cookie consent banners using a rule set (`rules.json`)
- Clicks the "Reject All" / "Necessary Only" / "Close" button based on your chosen block mode
- Falls back to text-pattern scanning when no named rule matches
- Records every banner kill to `chrome.storage.sync` for stats

## Files

| File | Role |
|---|---|
| `manifest.json` | MV3 manifest — permissions, content script, background worker |
| `content.js` | Injected into every page — detects and dismisses banners |
| `background.js` | Service worker — fetches remote rule updates every 6 hours |
| `popup.html` / `popup.js` | Extension popup — stats, whitelist toggle, dashboard link |
| `dashboard.html` / `dashboard.js` | Full dashboard — charts, site table, whitelist manager, block mode |
| `rules.json` | Bundled banner rules (CSS selectors per domain) |

## Key Concepts

- **Rules** — each rule has a `banner` selector and a `reject` selector; see [[Architecture#Rules Format]]
- **Block Mode** — global setting: `reject` (default), `necessary`, or `close`; see [[Architecture#Block Mode]]
- **Whitelist** — domains where the extension does nothing; managed from popup or dashboard
- **Remote Rules** — background fetches updated rules from GitHub every 6 hrs; used automatically when available

## Tests

Five test files, run with `npm test`:

- `test.js` — core `recordBannerKill` + `computeStats` logic
- `test-popup.js` — popup DOM rendering
- `test-background.js` — background service worker rule fetching
- `test-features.js` — unlimited site tracking, whitelist ops, block modes
- `test-sanity.js` — end-to-end storage, defaults, manifest permissions

## Session Notes

- [[Remove Freemium Logic]] — 2026-06-04: Stripped all Pro/free gating from the extension
