# Cookie Consent Killer 🍪

Automatically rejects cookie consent banners before you ever see them — free, open source, no tracking.

![Screenshot](screenshots/popup.png)

## What it does

Cookie Consent Killer injects into every page and scans for cookie consent dialogs on load and after (via MutationObserver), so banners that appear late or dynamically are still caught. It matches elements against `rules.json` and clicks the reject button automatically — no interaction required. Every dismissal is recorded in an on-device dashboard so you can see how many banners have been blocked today, all time, and per site. No data ever leaves your browser.

## Features

- Auto-rejects banners on 500+ sites
- MutationObserver catches banners that load after the page
- Dashboard showing banners blocked today and all time
- Whitelist manager — allow cookies on sites you trust
- Block mode options — reject all, accept necessary only, or just close
- Real-time rules updates from GitHub
- Sync across devices via `chrome.storage.sync`
- Fully open source, no tracking, no ads, no accounts

## Installation

### From Chrome Web Store

[Install from Chrome Web Store](#)

### Manual install (developer mode)

1. Clone or download this repo
2. Open Chrome and go to `chrome://extensions`
3. Enable **Developer Mode** (toggle in the top-right corner)
4. Click **Load unpacked** and select the project folder
5. The extension icon appears in your toolbar — you're done

## Adding rules for new sites

Open `rules.json` and add an entry for the site:

```json
{
  "banner": "#cookie-banner",
  "reject": "#cookie-reject-btn"
}
```

To find the right selector: right-click the reject button on any site → **Inspect** → copy the CSS selector from the Elements panel. Both `banner` and `reject` accept comma-separated selector lists if the site uses multiple variants.

PRs with new site rules are very welcome — see [Contributing](#contributing).

## Contributing

- Fork the repo
- Add rules to `rules.json` for sites not yet covered
- Open a PR with the domain and selector you added
- Bug reports and feature requests welcome via [Issues](../../issues)

## Privacy

The extension runs entirely in your browser. No data is sent anywhere — no analytics, no accounts, no telemetry. The only outbound network request it makes is fetching a `rules.json` update from this GitHub repository every 6 hours so new site rules reach you without a full extension update.

## License

[MIT](LICENSE) — do whatever you want with it.
