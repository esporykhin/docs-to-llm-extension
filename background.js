const DEFAULT_SETTINGS = {
  targetLanguage: "ru",
  includeSourceUrl: true
};

chrome.runtime.onInstalled.addListener(async () => {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  await chrome.storage.sync.set({ ...DEFAULT_SETTINGS, ...stored });

  if (chrome.sidePanel?.setPanelBehavior) {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "convert-page") {
    handleConvertPage(message)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : String(error)
        });
      });

    return true;
  }

  if (message?.type === "save-settings") {
    chrome.storage.sync
      .set(message.payload)
      .then(() => sendResponse({ ok: true }))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : String(error)
        })
      );

    return true;
  }

  if (message?.type === "get-settings") {
    chrome.storage.sync
      .get(DEFAULT_SETTINGS)
      .then((settings) => sendResponse({ ok: true, settings }))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : String(error)
        })
      );

    return true;
  }

  return false;
});

async function handleConvertPage(message) {
  const settings = {
    ...(await chrome.storage.sync.get(DEFAULT_SETTINGS)),
    ...(message.settings ?? {})
  };

  const tab = await chrome.tabs.get(message.tabId);
  validateTabUrl(tab?.url || "");
  const extraction = await requestPageExtraction(message.tabId);

  if (!extraction?.ok) {
    throw new Error(extraction?.error || "Failed to extract page content");
  }

  const baseDocument = buildBaseDocument(extraction.payload, settings);
  const output = await transformWithoutLlm(baseDocument, settings);

  return {
    output,
    title: extraction.payload.title,
    url: extraction.payload.url
  };
}

async function requestPageExtraction(tabId) {
  try {
    return await chrome.tabs.sendMessage(tabId, {
      type: "extract-doc-page"
    });
  } catch (error) {
    if (!isMissingReceiverError(error)) {
      throw error;
    }
  }

  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["content-script.js"]
  });

  return chrome.tabs.sendMessage(tabId, {
    type: "extract-doc-page"
  });
}

function validateTabUrl(url) {
  if (!url) {
    throw new Error("The active tab URL is not available yet. Reload the page and try again.");
  }

  if (/^(chrome|chrome-extension|edge|about|view-source):/i.test(url)) {
    throw new Error("This page is a browser-internal page. Open a normal documentation website and try again.");
  }
}

function isMissingReceiverError(error) {
  const message = error instanceof Error ? error.message : String(error);
  return /Receiving end does not exist/i.test(message);
}

function buildBaseDocument(payload, settings) {
  const lines = [`# ${payload.title || "Documentation"}`];

  if (settings.includeSourceUrl) {
    lines.push("", "## Metadata", `- Source: ${payload.url}`, `- Extracted at: ${new Date().toISOString()}`);

    if (payload.description) {
      lines.push(`- Description: ${payload.description}`);
    }
  }

  lines.push("", "## Clean Markdown", "", payload.markdown.trim());

  return lines.join("\n");
}

async function transformWithoutLlm(documentText, settings) {
  if (!settings.targetLanguage || settings.targetLanguage === "none") {
    return documentText;
  }

  const translated = await translateMarkdown(documentText, settings.targetLanguage);
  return translated;
}

async function translateMarkdown(markdown, targetLanguage) {
  const segments = splitMarkdownForTranslation(markdown);
  const translatedSegments = [];

  for (const segment of segments) {
    if (!segment.translatable || !segment.text.trim()) {
      translatedSegments.push(segment.text);
      continue;
    }

    const translated = await translateTextSegment(segment.text, targetLanguage);
    translatedSegments.push(translated);
  }

  return translatedSegments.join("");
}

function splitMarkdownForTranslation(markdown) {
  const lines = markdown.split("\n");
  const segments = [];
  let buffer = [];
  let inCodeBlock = false;

  const flushBuffer = (translatable) => {
    if (!buffer.length) {
      return;
    }

    segments.push({
      translatable,
      text: buffer.join("\n") + "\n"
    });
    buffer = [];
  };

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      flushBuffer(!inCodeBlock);
      buffer.push(line);
      flushBuffer(false);
      inCodeBlock = !inCodeBlock;
      continue;
    }

    buffer.push(line);
  }

  flushBuffer(!inCodeBlock);

  if (segments.length && !markdown.endsWith("\n")) {
    const last = segments[segments.length - 1];
    last.text = last.text.replace(/\n$/, "");
  }

  return segments;
}

async function translateTextSegment(text, targetLanguage) {
  const chunks = createChunks(text, 3500);
  const translatedParts = [];

  for (const chunk of chunks) {
    const url = new URL("https://translate.googleapis.com/translate_a/single");
    url.searchParams.set("client", "gtx");
    url.searchParams.set("sl", "auto");
    url.searchParams.set("tl", targetLanguage);
    url.searchParams.set("dt", "t");
    url.searchParams.set("q", chunk);

    const response = await fetch(url.toString());
    if (!response.ok) {
      throw new Error(`Translation failed with status ${response.status}`);
    }

    const data = await response.json();
    const translated = Array.isArray(data?.[0])
      ? data[0].map((item) => item?.[0] || "").join("")
      : "";

    translatedParts.push(translated);
  }

  return translatedParts.join("");
}

function createChunks(text, maxLength) {
  if (text.length <= maxLength) {
    return [text];
  }

  const chunks = [];
  let cursor = 0;

  while (cursor < text.length) {
    let end = Math.min(cursor + maxLength, text.length);
    if (end < text.length) {
      const slice = text.slice(cursor, end);
      const breakIndex = Math.max(
        slice.lastIndexOf("\n\n"),
        slice.lastIndexOf("\n"),
        slice.lastIndexOf(". ")
      );

      if (breakIndex > 500) {
        end = cursor + breakIndex + 1;
      }
    }

    chunks.push(text.slice(cursor, end));
    cursor = end;
  }

  return chunks;
}
