---
title: Remove Freemium Logic
tags:
  - project/cookie-consent-killer
  - session
  - refactor
created: 2026-06-04
status: done
---

# Session: Remove Freemium Logic

**Date:** 2026-06-04
**Scope:** Stripped all Pro/free gating from [[Cookie Consent Killer]] — every feature now works for all users with no restrictions.

> [!success] All 52 tests pass
> `npm test` — 10 + 6 + 7 + 15 + 14 tests across 5 files

## What Was Removed

### `content.js`

- `loadRules(isPro)` → `loadRules()` — removed the `isPro` parameter; remote rules are now used for everyone when cached
- `getStoredState()` — removed `cck_isPro` from the keys read and from the returned state object
- `recordBannerKill()` — removed the 10-site cap: the `!isPro && ... Object.keys(sites).length >= 10` guard and `cck_sites_hidden` counter are gone
- `init()` — no longer passes `isPro` to `loadRules()`

### `popup.js`

- Removed `cck_isPro` from `STORAGE_KEYS`
- `setupWhitelistBtn()` — removed the `isPro` gate; whitelist button is always functional
- Deleted `setupSupportLink()` — the function that showed "FREE PLAN" / "PRO PLAN" badge and a locked/unlocked Priority Support link
- Removed the `setupSupportLink(data)` call from the initial storage load

### `popup.html`

| Removed | What it was |
|---|---|
| `<span class="free-badge" id="popup-plan-badge">FREE PLAN</span>` | Plan badge in footer |
| `<button class="btn-upgrade">Upgrade →</button>` | Upgrade button in footer |
| `<span id="popup-support-link"></span>` | Support link placeholder |
| `.btn-upgrade { … }` CSS | Upgrade button styles |
| `.btn-whitelist.upgrade-prompt { … }` CSS | Orange locked-whitelist style |
| `.free-badge { … }` CSS | Badge styles |

### `dashboard.js`

- Removed `cck_isPro` and `cck_sites_hidden` from `STORAGE_KEYS`
- `renderStats()` — removed `isPro` variable; removed the locked "🔒 N more sites hidden" table row
- Changed `badge-pro` → `badge-warn` on unknown banner items (they're just unhandled, not a Pro feature)
- `renderWhitelist()` — removed the `!isPro` gate that showed "🔒 Whitelist is a Pro feature"
- `renderBlockMode()` — removed the `!isPro` gate that hid the mode buttons and showed "🔒 Block Mode is a Pro feature"
- Deleted `renderSupportWrap()` — removed the function and its call from initial load

### `dashboard.html`

| Removed | What it was |
|---|---|
| `v1.0.0 · free plan` text | Changed to just `v1.0.0` in topbar |
| `<button class="btn-upgrade">Upgrade to Pro →</button>` | Upgrade button in topbar |
| `<div class="stat-delta">needs pro to fix</div>` | Changed to `not in rules.json` |
| `id="blockmode-pro-badge"` span | PRO badge next to Block Mode title |
| `id="blockmode-locked"` div | "🔒 Block Mode is a Pro feature" message |
| `<!-- PREMIUM CTA -->` section | Entire upgrade callout with pricing |
| `id="dash-support-wrap"` div | Priority Support link placeholder |
| `.btn-upgrade { … }` CSS | Topbar upgrade button styles |
| `.btn-upgrade-lg { … }` CSS | Premium CTA large button styles |
| `.premium-callout { … }` CSS | Entire premium CTA component styles |
| `.premium-left`, `.premium-features`, `.premium-feat` CSS | Premium CTA inner styles |
| `.badge-pro { … }` CSS | Orange "pro" badge on unknown items |

### Test Files Updated

All four affected test files were updated so the test logic mirrors the new (unlimited) behaviour:

- **`test.js`** — inline `recordBannerKill` updated to remove the 10-site cap
- **`test-features.js`** — `makeRecordBannerKill` updated; Step 3 rewritten from "domain limit" tests to "unlimited site tracking" tests; `cck_isPro: true` removed from whitelist mock
- **`test-sanity.js`** — `makeRecordBannerKill` updated; Section 1 renamed to "Unlimited site tracking" (tests 11 sites all saved); Section 2 renamed to "Full feature set"; Section 3 renamed to "Default state — graceful defaults" (3rd test changed from `isPro === false` to `enabled defaults to true`); Section 4 storage payload cleaned of `cck_isPro` and `cck_sites_hidden`

## What Was NOT Changed

- `manifest.json` — no permissions were added solely for licensing; all 4 permissions (`storage`, `alarms`, `tabs`, `activeTab`) are needed for core functionality
- `background.js` — already had no Pro gating; rule refresh runs for everyone
- The remote rules fetch mechanism — kept intact, now benefits all users

## Before / After: Features

| Feature | Before | After |
|---|---|---|
| Site tracking | Capped at 10 domains for free users | Unlimited for everyone |
| Whitelist manager | Locked (Pro only) | Fully unlocked |
| Block mode options | Locked (Pro only) | Fully unlocked |
| Real-time rule updates | Pro only (remote rules) | Everyone gets remote rules |
| Priority support link | Hidden for free users | Removed entirely |
