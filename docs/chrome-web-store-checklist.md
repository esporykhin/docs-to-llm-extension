# Chrome Web Store Checklist

## Code package

- `manifest.json` uses Manifest V3
- extension icons are included in `assets/icons/`
- side panel experience is enabled by default
- README, MIT license, and `.gitignore` are present

## Before publishing

1. Load the extension locally from `chrome://extensions`
2. Verify conversion on 3-5 real documentation sites
3. Zip the repository contents, not the parent folder
4. Prepare Chrome Web Store listing assets:
   - 128x128 icon
   - screenshots of the side panel
   - short description
   - detailed description
   - privacy disclosure for remote translation requests

Prepared assets in this repository:

- `assets/store/promo-small-440x280.png`
- `assets/store/promo-marquee-1400x560.png`
- `assets/store/screenshot-1-convert.png`
- `assets/store/screenshot-2-progress.png`
- `assets/store/screenshot-3-collection.png`
- `assets/store/screenshot-4-export.png`
- `docs/chrome-web-store-listing.md`
- `PRIVACY.md`

## Permissions disclosure

The extension requests:

- `activeTab` to read the current page on demand
- `storage` to save settings and the collected multi-page context
- `scripting` to inject the extractor when needed
- `sidePanel` to open the right-side drawer UI
- host access to regular `http/https` documentation pages and `translate.googleapis.com`

## Privacy note

The regular translation flow sends extracted text to `translate.googleapis.com`. Mention that clearly in the store listing and privacy information.
