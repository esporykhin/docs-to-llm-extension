# Docs to LLM

Docs to LLM is a Chrome extension that converts messy documentation pages into clean Markdown that is easier to paste into an LLM. It opens in the Chrome side panel, can translate extracted content, and lets you build a multi-page documentation collection across multiple routes and tabs.

## Features

- side panel workflow instead of a cramped popup
- one-click extraction from the active documentation page
- Markdown conversion for headings, paragraphs, lists, tables, quotes, and code blocks
- progress bar and explicit conversion states
- multi-page collection with add, browse, merge, copy, and download flows
- white and blue UI with Chrome-extension-ready icons
- local settings via `chrome.storage.sync`
- local collection memory via `chrome.storage.local`

## How It Works

1. Open a documentation page.
2. Click the extension icon to open the right-side panel.
3. Choose the target language and whether to include source metadata.
4. Click `Convert current page`.
5. Review the extracted Markdown.
6. Click `Add to collection` if you want to keep that page in a larger docs pack.
7. Navigate to another docs page and repeat.
8. Switch to `Whole collection` when you want one merged Markdown document.

## Installation

1. Open `chrome://extensions`.
2. Enable `Developer mode`.
3. Click `Load unpacked`.
4. Select this folder:
   `/Users/evgeny/Desktop/Проекты разработка/docs-to-llm-extension`
5. Click the extension icon to open the side panel.

## Repository Structure

- `manifest.json` — Chrome extension manifest
- `background.js` — orchestration, extraction requests, translation pipeline
- `content-script.js` — DOM extraction and Markdown serialization
- `sidepanel.html`, `sidepanel.js`, `styles.css` — main side panel UI
- `options.html`, `options.js` — settings page
- `assets/icons/` — packaged extension icons
- `assets/icon-source.svg` — editable icon source
- `docs/chrome-web-store-checklist.md` — publishing notes

## Permissions

- `activeTab` — read the current page on demand
- `storage` — save settings and the collected multi-page context
- `scripting` — inject the extractor when the content script is not attached yet
- `sidePanel` — open the extension as a right-side drawer
- `http://*/*`, `https://*/*` — access regular documentation sites when you explicitly run conversion
- `https://translate.googleapis.com/*` — translate extracted text in the regular flow

## Privacy

This extension does not use an LLM in the default processing flow. If translation is enabled, extracted text is sent to `translate.googleapis.com`, so that behavior should be disclosed in the Chrome Web Store listing and privacy text.

## Known Limitations

- extraction quality depends on the documentation site markup
- some sites render content inside shadow DOM, canvas, or custom interactive widgets
- translation preserves code blocks, but technical inline text can still need manual cleanup

## Chrome Web Store Prep

The code package is ready for local loading and packaging. For publishing details, see [docs/chrome-web-store-checklist.md](docs/chrome-web-store-checklist.md).

## License

MIT. See [LICENSE](LICENSE).
