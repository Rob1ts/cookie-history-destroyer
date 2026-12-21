# Cookie&History Destroyer

<p align="center">
  <img src="docs/banner.png" alt="Cookie&History Destroyer" width="100%" />
</p>

<p align="center">
  <strong>Wipes history, cookies and site data… without losing what matters to you.</strong><br />
  Extension for Blink browsers with per-domain allowlists, custom intervals and a Spanish/English UI.
</p>

<p align="center">
  <a href="README.es.md">🇪🇸 Español</a> · <strong>🇬🇧 English</strong>
</p>

<p align="center">
  <a href="https://github.com/Rob1ts/cookie-history-destroyer/releases"><img alt="Release" src="https://img.shields.io/github/v/release/Rob1ts/cookie-history-destroyer?style=flat-square&color=8b5cff" /></a>
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-8b5cff?style=flat-square" />
  <img alt="Chromium Blink" src="https://img.shields.io/badge/Chromium-Blink-2fe3ae?style=flat-square" />
  <img alt="Spanish and English UI" src="https://img.shields.io/badge/UI-Espa%C3%B1ol%20%7C%20English-6d3df5?style=flat-square" />
  <img alt="100% local data" src="https://img.shields.io/badge/Data-100%25%20local-16a34a?style=flat-square" />
</p>

<p align="center">
  <img src="docs/popup-history.png" width="330" alt="Popup History tab" />
  <img src="docs/popup-cookies.png" width="330" alt="Popup Cookies tab" />
</p>

<p align="center">
  <sub>Popup UI: history, cookies and site data, with a per-domain allowlist.</sub>
</p>

## What it does

Cookie&History Destroyer periodically deletes your browsing history, cookies and — if you enable it — the rest of a site's data, **while respecting the domains you protect**.

- **History and cookies kept separate**, each with its own interval from 1 minute to 7 days.
- **Per-domain allowlist**: one rule protects `example.com` and all of its subdomains.
- **Protect the current site** from the popup, in one click and with visible state.
- **Custom lists** editable as chips.
- **Optional deletion of other data**: local storage, IndexedDB, cache, CacheStorage, filesystems and service workers.
- **Bilingual** Spanish/English and dark/light theme, with your language and theme remembered.
- **All local**: settings and stats live in `chrome.storage.local`, with no servers and no telemetry.

## Installation

### From the release

1. Download `cookie-history-destroyer-1.0.0.zip` from [Releases](https://github.com/Rob1ts/cookie-history-destroyer/releases) and unzip it.
2. Open `brave://extensions`, `chrome://extensions`, `helium://extensions` or your browser's equivalent.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the unzipped folder.

> It's a build-free extension: the release ZIP contains exactly the files the browser needs.

### From source

```bash
git clone https://github.com/Rob1ts/cookie-history-destroyer.git
```

Load the repository folder as an unpacked extension. There are no dependencies and no build step.

## Usage

1. Go to a site you want to keep and open the popup.
2. Click **History** or **Cookies** under "Current site" to protect it. Click again to remove the protection.
3. Turn on **Automatic cleanup** on each tab and pick the interval, or use **Now** (asks for confirmation) to clean right away.
4. If you also want to delete storage and cache, enable **Also delete other data** on the Cookies tab.

Automatic cleanup is **off** by default.

## How it works

| Piece | API |
| --- | --- |
| History | `chrome.history` — walks the entire history page by page and deletes URLs outside the allowlist. |
| Cookies | `chrome.cookies` — regular and **partitioned (CHIPS)** cookies via `partitionKey`. |
| Other data | `chrome.browsingData` with `excludeOrigins` to skip protected domains. |
| Scheduling | `chrome.alarms` from the Manifest V3 service worker. |
| Settings | `chrome.storage.local`. |

Every run goes through *all* history and *all* cookies, not just what's new since last time.

### Allowlist

- **History**: URLs whose hostname matches a rule or is a subdomain of it are kept.
- **Cookies**: matching is done in both directions, so protecting `mail.example.com` also keeps the parent-domain `.example.com` cookie that site relies on.
- **Storage**: exclusion is by exact origin (`https://domain`). If you protect a specific subdomain, add its rule or keep it open during cleanup: origins of open tabs that match the allowlist are excluded too.

## Permissions and privacy

| Permission | Why |
| --- | --- |
| `history` | Read and delete history. |
| `cookies` + `<all_urls>` | Read and delete cookies from any site. |
| `browsingData` | Delete storage, cache and service workers when the option is on. |
| `storage` | Store settings, lists and stats locally. |
| `alarms` | Schedule the periodic cleanups. |
| `tabs` | Know which site is open for the allowlist button. |

There are no network connections: the extension runs entirely on your machine. You can review [background.js](background.js) and [popup/popup.js](popup/popup.js).

## Caveats

- Enabling cookie cleanup **will sign you out** of sites that aren't protected. With "Also delete other data" you also lose data saved by websites.
- Deletion is **irreversible**.
- Open tabs can recreate cookies right after they're deleted.
- `chrome://settings/content/all` (`helium://settings/content/all`) groups a site's cookies **and other data**: a site still showing up there doesn't mean it kept its cookies.
- Chrome decides the exact timing of alarms: if the browser was closed, cleanup may be delayed.
- It only affects the profile where it's installed; in incognito you have to enable it explicitly.
- It deletes cookies and site data, not saved passwords, bookmarks or downloads.

## Development

No build and no dependencies: HTML, CSS and modern JavaScript on top of the extension APIs.

```
cookie-history-destroyer/
├── manifest.json          Manifest V3
├── background.js          Service worker: alarms, cleanup and messaging
├── shared/
│   ├── matching.js        Domain normalization and comparison
│   ├── i18n.js            Spanish/English translations
│   └── storage.js         Default settings and chrome.storage access
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── icons/                 PNG icons
├── docs/                  Banner and screenshots
└── tools/
    └── make-icons.ps1     Regenerates the icons with System.Drawing
```

- Regenerate icons: `pwsh -File tools/make-icons.ps1`.
- After changing code: reload the extension from your browser's extensions page.
- Tested on **Helium** (Chromium) and built for Chrome, Edge, Brave, Opera, Vivaldi and Arc.

## License

This project is distributed under the **GNU General Public License v3.0** (GPL-3.0). See the [LICENSE](LICENSE) file for the full text. You can reuse, modify and redistribute the code as long as derivative works are distributed under the same license.
